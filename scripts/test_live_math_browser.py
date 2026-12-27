"""Use the runner's Chrome. Keep model, outside services and microphone offline."""
import shutil
import subprocess
import tempfile
from pathlib import Path

html = Path("docs/live-math.html").read_text()
probe = """
<script>
window.addEventListener('error',e=>document.title='FAIL '+e.message);
async function checkShell(){
 if(!active){setTimeout(checkShell,50);return}
 if(document.querySelectorAll('nav button').length!==9||worker||document.querySelector('iframe'))throw Error('eager setup');
 if(document.body.scrollWidth>innerWidth)throw Error('phone overflow');
 text.value='recover this';text.oninput();
 if(read('draft'+active.id)!==text.value)throw Error('draft');
 const before=active;
 for(const name of tabs)go(name);
 if(document.querySelectorAll('body *').length>250)throw Error('large DOM');
 go('Talk');
 const t={n:1,user:'test',reply:'fixture',head:'abc',state:active.state,receipt:{pin:42}};
 const next=fold(active,t);
 await commit(next,t,{pin:42});
 await select(await get('dots',before.id));
 if((await get('turns',[active.id,1])).reply!=='fixture'||active.total!==1)throw Error('restore');
 document.title='GALAXY_PASS';
}
checkShell();
</script>
"""
with tempfile.TemporaryDirectory() as folder:
    file = Path(folder) / "probe.html"
    file.write_text(html.replace("</body>", probe + "</body>"))
    result = subprocess.run([
        shutil.which("google-chrome") or "chromium", "--headless", "--disable-gpu",
        "--no-sandbox", "--window-size=390,844", "--disable-background-networking",
        "--host-resolver-rules=MAP * ~NOTFOUND", "--virtual-time-budget=6000",
        "--user-data-dir=" + folder + "/profile", "--dump-dom", file.as_uri()
    ], capture_output=True, text=True, timeout=45, check=True)
    assert "<title>GALAXY_PASS</title>" in result.stdout, result.stdout[:450]
