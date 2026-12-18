from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_public_pages_chat_has_no_native_form_submission_path():
    html = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
    script = (ROOT / "docs" / "chat.js").read_text(encoding="utf-8")
    assert '<div class="bar" id="bar" role="form"' in html
    assert '<form class="bar" id="bar"' not in html
    assert '<button id="send" type="button"' in html
    assert "send.addEventListener('click', submitMessage)" in script
    assert "bar.addEventListener('submit'" not in script
    assert "bar.requestSubmit()" not in script
    assert "submitMessage();" in script


def test_public_pages_chat_form_markup_is_balanced():
    html = (ROOT / "docs" / "index.html").read_text(encoding="utf-8")
    assert html.count("<form") == html.count("</form>")
    assert '<div class="bar" id="bar" role="form"' in html
