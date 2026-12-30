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


def test_light_generation_plan_protects_constrained_tabs():
    script = (ROOT / "docs" / "chat.js").read_text(encoding="utf-8")
    models = (ROOT / "docs" / "onyxx-models.mjs").read_text(encoding="utf-8")
    worker = (ROOT / "docs" / "onyxx-model-worker.js").read_text(encoding="utf-8")
    assert "const LIGHT_TALK = IS_IOS || window.__zerefSafeMode === true" in script
    assert "maxNew: GUEST_MAX_NEW" in script
    assert "maxNew: 160" not in script
    assert "one generation per turn" in script
    assert "BRAIN_TEARDOWN_MS = LIGHT_TALK ? 1500 : 700" in script
    assert "composerSaveTimer" in script
    assert "? 32 : 64" in models
    assert "Math.min(msg.maxNew || 32, 64)" in worker
    assert "location.reload" not in script


def test_model_resident_governor_is_per_owner():
    boot = (ROOT / "docs" / "boot-guard.js").read_text(encoding="utf-8")
    script = (ROOT / "docs" / "chat.js").read_text(encoding="utf-8")
    models = (ROOT / "docs" / "onyxx-models.mjs").read_text(encoding="utf-8")
    # One shared flag let a guest unload clear the governor while her
    # brain was still resident, stacking pollers beside a loaded model
    # until iOS reclaimed the tab (the refresh). Owners are separate.
    assert "residentOwners" in boot
    assert "__zerefSetModelResident(true, 'guest')" in models
    assert "__zerefSetModelResident(false, 'guest')" in models
    assert "setResident(true, 'brain')" in script
    assert "setResident(false, 'brain')" in script
    assert "setResident(guestMouth())" not in script
    assert "location.reload" not in boot
