"""Crea il plugin per OrcaSlicer (un solo file .py) da index.html e motore.js.

    python orca/build_orca_plugin.py  ->  orca/dist/photo_to_outline.py
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "orca", "dist")
PLUGIN_VERSION = "0.1.1"

# Orca carica la pagina da una stringa, senza indirizzo: ricaricarla lascerebbe la scheda
# bianca. Per questo l'app gira in un iframe che questo guscio puo ridisegnare.
SHELL = r"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>:root{color-scheme:light dark}html,body{margin:0;height:100%;overflow:hidden}
iframe{border:0;width:100%;height:100%;display:block}</style></head><body><script>
const APP=/*ORCA_APP*/;const plate=/*ORCA_PLATE*/;let lang=/*ORCA_LANG*/,prefs=/*ORCA_PREFS*/,handler=null;
const host=(window.orca&&typeof window.orca.postMessage==='function')?window.orca:null;
if(host&&typeof host.onMessage==='function')host.onMessage(m=>{if(handler)handler(m);});
window.ORCA_BRIDGE=host&&{postMessage:m=>host.postMessage(m),onMessage:f=>{handler=f;},
 setPrefs:p=>{prefs=p;host.postMessage({type:'set_prefs',prefs:p});},
 setLang:l=>{lang=l;host.postMessage({type:'set_lang',lang:l});setTimeout(show,0);}};
function show(){handler=null;const f=document.createElement('iframe');
 f.srcdoc=APP.replace('<!--ORCA_BOOT-->',()=>'<script>window.ORCA_BOOT='+JSON.stringify({lang,plate,prefs}).replace(/</g,'\\u003c')+';window.ORCA_BRIDGE=parent.ORCA_BRIDGE;<'+'/script>');
 const old=document.querySelector('iframe');if(old)old.remove();document.body.appendChild(f);f.focus();}
window.noReload=e=>{const k=(e.key||'').toLowerCase();if(k==='f5'||((e.ctrlKey||e.metaKey)&&k==='r')||(e.altKey&&(k==='arrowleft'||k==='arrowright')))e.preventDefault();};
addEventListener('keydown',noReload,true);show();
</script></body></html>"""


def read(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as f:
        return f.read()


def sub1(s, old, new):
    if s.count(old) != 1:
        sys.exit("atteso una volta sola: %r, trovato %d" % (old[:60], s.count(old)))
    return s.replace(old, new, 1)


def build():
    page = read("index.html")
    for name in ("lib/three.min.js", "lib/OrbitControls.js", "motore.js"):
        page = sub1(page, '<script src="%s"></script>' % name, "<script>" + read(*name.split("/")) + "</script>")
    if '"""' in page or page.endswith("\\"):
        sys.exit("la pagina non si puo inserire in una stringa tra triple virgolette")
    out = read("orca", "plugin_template.py")
    for key, text in (("ICON", read("orca", "icon.svg").strip()), ("SHELL", SHELL), ("PAGE", page)):
        out = sub1(out, 'r"""__%s__"""' % key, 'r"""' + text + '"""')
    out = out.replace("__VERSION__", PLUGIN_VERSION, 1)
    compile(out, "photo_to_outline.py", "exec")
    os.makedirs(DIST, exist_ok=True)
    dest = os.path.join(DIST, "photo_to_outline.py")
    with open(dest, "w", encoding="utf-8", newline="\n") as f:
        f.write(out)
    print(dest, PLUGIN_VERSION, "%d KB" % (len(out) // 1024))


if __name__ == "__main__":
    build()
