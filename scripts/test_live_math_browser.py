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
    assert page.locator("nav button").count() == 9
    assert page.evaluate("!worker && !document.querySelector('iframe')")
    assert page.evaluate("document.body.scrollWidth <= innerWidth")
    page.fill("#draft", "recover this")
    page.reload()
    page.wait_for_function("document.getElementById('draft').value === 'recover this'")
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
