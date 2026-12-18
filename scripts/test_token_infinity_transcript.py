from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


def main():
    chat_source = (ROOT / "docs" / "chat.js").read_text(encoding="utf-8")
    brain_source = (ROOT / "docs" / "zeref-brain" / "brain.mjs").read_text(encoding="utf-8")
    adaptive_source = (ROOT / "docs" / "zeref-brain" / "adaptive-state.mjs").read_text(encoding="utf-8")
    memory_source = (ROOT / "docs" / "zeref-brain" / "git-memory.mjs").read_text(encoding="utf-8")
    assert "token-infinity.mjs" in chat_source
    assert "verifyTranscript" in chat_source and "readRecentMessages" in chat_source
    assert "appendTurn" in chat_source and "savedCondition54" in chat_source
    assert "KEEP_TURNS" not in chat_source
    assert "await writeTranscript(" not in chat_source
    assert "countTokens: (text) => tokenizer.encode(String(text), true).length" in brain_source
    assert "const DB_VERSION = 4;" in chat_source
    assert "const VERSION = 4;" in adaptive_source
    assert "const DB_VERSION = 4;" in memory_source

    handler = partial(QuietHandler, directory=str(ROOT))
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    base = "http://127.0.0.1:%d" % server.server_address[1]
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            page = browser.new_page()
            page.goto(base + "/docs/zeref-brain/manifest.json")
            first = page.evaluate("""async () => {
              const manifest = await fetch('/docs/zeref-brain/manifest.json').then(r => r.json());
              const tokenizerModule = await import('/docs/zeref-brain/tokenizer.mjs');
              const tokenizerText = await fetch('/docs/zeref-brain/' + manifest.tokenizer.file).then(r => r.text());
              const tokenizer = new tokenizerModule.ZerefTokenizer(tokenizerText);
              const countTokens = value => tokenizer.encode(String(value), true).length;
              const store = await import('/docs/zeref-brain/token-infinity.mjs');
              const sessionKey = 'token-infinity-test-' + crypto.randomUUID();
              const messages = [];
              for (let index = 0; index < 200; index++) {
                messages.push({ role: 'user', content: 'Question ' + index + ': explain the stable memory page.' });
                messages.push({ role: 'assistant', content: 'Answer ' + index + ': the page is stored and verified.' });
              }
              const migration = await store.migrateMessages(messages, { countTokens, sessionKey });
              const verification = await store.verifyTranscript({ sessionKey });
              const all = await store.readAllMessages({ sessionKey });
              const recent = await store.readRecentMessages({ countTokens, maxTokens: 1984, sessionKey });
              const chainOk = all.pages.every((page, index) =>
                page.sequence === index + 1 &&
                page.previousDigest === (index ? all.pages[index - 1].id : '0'.repeat(64)));
              const pageBoundsOk = all.pages.every(page => page.tokenCount <= 2048);
              const condition54 = Array(54).fill(0.25);
              const randomBytes = crypto.getRandomValues(new Uint8Array(96));
              const randomText = btoa(String.fromCharCode(...randomBytes));
              const randomMessages = [
                { role: 'user', content: 'Random payload ' + randomText },
                { role: 'assistant', content: 'Stored without compression.' },
              ];
              const randomTokenCount = countTokens(store.formatPromptMessages(randomMessages));
              const appended = await store.appendTurn({
                messages: randomMessages, condition54, tokenCount: randomTokenCount, sessionKey,
              });
              const randomPage = await store.readPage(appended.pageDigest);
              const originalBytes = new TextEncoder().encode(JSON.stringify(randomMessages)).byteLength;
              const storedBytes = new TextEncoder().encode(JSON.stringify(randomPage.messages)).byteLength;
              const randomTokenRatio = storedBytes / originalBytes;
              const afterAppend = await store.verifyTranscript({ sessionKey });
              window.__tokenInfinityTest = { sessionKey, rootHash: afterAppend.rootHash };
              return {
                sessionKey, migration, verification, messageCount: all.messages.length, pageCount: all.pages.length,
                chainOk, pageBoundsOk, recentTokens: recent.stats.promptTokens,
                recentLimit: recent.stats.maxPromptTokens, recentDropped: recent.stats.droppedMessages,
                append: appended, afterAppend, randomTokenRatio,
                condition54Ok: JSON.stringify(randomPage.condition54) === JSON.stringify(condition54),
                pageDigestOk: randomPage.id === randomPage.digest,
              };
            }""")
            assert first["migration"]["status"] == "migrated", first
            assert first["migration"]["droppedMessages"] == 0, first
            assert first["migration"]["pageCount"] == 200, first
            assert first["migration"]["messageCount"] == 400, first
            assert first["verification"]["valid"] is True, first
            assert first["messageCount"] == 400, first
            assert first["pageCount"] == 200, first
            assert first["chainOk"] is True, first
            assert first["pageBoundsOk"] is True, first
            assert first["recentTokens"] <= first["recentLimit"] <= 2048, first
            assert first["recentDropped"] == 0, first
            assert first["append"]["newNodes"] == 1, first
            assert first["append"]["droppedMessages"] == 0, first
            assert first["afterAppend"]["pageCount"] == 201, first
            assert first["afterAppend"]["messageCount"] == 402, first
            assert first["condition54Ok"] is True, first
            assert first["pageDigestOk"] is True, first
            assert first["randomTokenRatio"] == 1.0, first

            page.reload()
            second = page.evaluate("""async sessionKey => {
              const store = await import('/docs/zeref-brain/token-infinity.mjs');
              const verification = await store.verifyTranscript({ sessionKey });
              const all = await store.readAllMessages({ sessionKey });
              return { verification, rootHash: verification.rootHash, messageCount: all.messages.length, pageCount: all.pages.length };
            }""", first["sessionKey"])
            assert second["verification"]["valid"] is True, second
            assert second["rootHash"] == first["afterAppend"]["rootHash"], second
            assert second["messageCount"] == 402, second
            assert second["pageCount"] == 201, second
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
    print("TOKEN_INFINITY_TRANSCRIPT_PASS 200 turns, 201 pages, 402 messages, dropped=0, exact 54D state, stable reload root, random payload ratio=1.00")


if __name__ == "__main__":
    main()
