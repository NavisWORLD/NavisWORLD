"""Run the real page in Chromium with networking disabled."""
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.route("https://**/*", lambda route: route.abort())
    url = Path("docs/live-math.html").resolve().as_uri()
    page.goto(url)
    page.wait_for_function("document.getElementById('send').disabled === false")
    assert page.locator("nav button").count() == 11
    assert page.evaluate("!worker && !document.querySelector('iframe')")
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.fill("#draft", "recover this")
    page.reload()
    page.wait_for_function("document.getElementById('draft').value === 'recover this'")
    # Consent must precede even the worker constructor. No network or mic.
    page.evaluate("""() => {
        window.starts=0;
        window.Worker=class {
            constructor(){window.starts++}
            postMessage(){}
            terminate(){window.stopped=true}
        };
    }""")
    page.click("#send")
    page.wait_for_selector("#consent[open]")
    assert page.evaluate("!hosting && starts===0")
    page.click("#decline")
    assert page.input_value("#draft") == "recover this"
    page.click("#call")
    page.wait_for_selector("#consent[open]")
    assert page.evaluate("!recognizer && !calling && starts===0")
    page.keyboard.press("Escape")
    page.press("#draft", "Enter")
    page.click("#agree")
    page.wait_for_function("hosting && starts===1 && busy")
    page.click("#hosting")
    assert page.evaluate("!hosting && !worker && stopped && !busy")
    page.click("#hosting")
    page.click("#agree")
    page.evaluate("window.dispatchEvent(new Event('pagehide'))")
    assert page.evaluate("!hosting && starts===1")
    page.reload()
    page.wait_for_function("document.getElementById('send').disabled === false")
    assert page.evaluate("!hosting && !worker")
    # New Create host controls use the same per-visit consent and stop path.
    page.get_by_role("button", name="Create beast", exact=True).click()
    page.wait_for_selector("#host-status")
    assert "Device off" in page.locator("#host-status").inner_text()
    assert page.get_by_text("Your beasts", exact=True).count() == 1
    page.click("#host-use")
    page.wait_for_selector("#consent[open]")
    assert page.evaluate("!hosting && !worker")
    page.click("#agree")
    assert page.evaluate("hosting && !worker")
    assert "Device on" in page.locator("#host-status").inner_text()
    page.click("#host-stop")
    assert page.evaluate("!hosting && !worker")
    assert "Device off" in page.locator("#host-status").inner_text()
    assert page.get_by_role("link", name="Choose, download or delete a helper").get_attribute("href").endswith("#models")
    page.get_by_role("button", name="Talk", exact=True).click()
    page.evaluate("window.__sameDocument=42")
    page.fill("#draft", "typed without navigation")
    assert page.evaluate("window.__sameDocument===42")
    page.evaluate("tabs.forEach(go)")
    assert page.locator("body *").count() < 250
    page.evaluate("""async () => {
        go('Talk');
        const t={n:1,user:'test',reply:'fixture',head:'abc',state:active.state,receipt:{pin:42}};
        await commit(fold(active,t),t,{pin:42});
    }""")
    page.reload()
    page.wait_for_selector("#messages .z")
    assert page.evaluate("active.total===1 && weights.pin===42")
    assert page.evaluate("get('turns',[active.id,1]).then(t=>t.reply)") == "fixture"
    assert not errors, errors
    browser.close()
