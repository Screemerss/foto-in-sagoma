"""Prova del plugin costruito, con un finto modulo `orca`:  python prove/prova_plugin.py
Controlla pagina, scrittura dell'STL e nomi; scrive prove/guscio.html per provarlo nel browser."""
import base64, os, struct, sys, tempfile, time, types, importlib.util
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
tmp = tempfile.mkdtemp(); reg = []
orca = types.ModuleType("orca")
class Base:
    def __init__(self): pass
orca.base = Base; orca.plugin = lambda c: c; orca.register_capability = reg.append
orca.request_permissions = lambda **k: None
orca.pages = types.SimpleNamespace(PagesPluginCapabilityBase=type("P", (Base,), {"post_message": lambda s, m: out.append(m)}))
orca.script = types.SimpleNamespace(ScriptPluginCapabilityBase=type("S", (Base,), {}))
orca.host = types.SimpleNamespace(plugin=types.SimpleNamespace(storage=lambda: tmp), app_info=lambda: {"language": "it_IT"})
sys.modules["orca"] = orca; out = []
spec = importlib.util.spec_from_file_location("photo_to_outline", os.path.join(ROOT, "orca", "dist", "photo_to_outline.py"))
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
m.OutlinePlugin().register_capabilities(); assert [c.__name__ for c in reg] == ["OutlinePage", "OutlineWindow"]
m._icon_path = lambda: ""; placed = []; m._place_on_plate = lambda p: placed.append(p)
page = reg[0](); ui = page.get_ui(); assert page.get_name() == "Foto in sagoma" and "__" + "PAGE__" not in ui
data = b"\0" * 80 + struct.pack("<I", 1) + b"\1" * 50
page.on_message({"type": "stl_begin", "id": "a", "name": "../../x y.stl", "size": len(data)})
for i in range(0, len(data), 60): page.on_message({"type": "stl_chunk", "id": "a", "data": base64.b64encode(data[i:i + 60]).decode()})
page.on_message({"type": "stl_end", "id": "a"}); time.sleep(1)
assert out[-1]["ok"] and len(placed) == 1 and open(placed[0], "rb").read() == data, out
assert os.path.dirname(placed[0]) == os.path.join(tmp, "stl"), placed
page.on_message({"type": "stl_begin", "id": "b", "name": "b.stl", "size": 9}); page.on_message({"type": "stl_end", "id": "b"})
assert out[-1]["ok"] is False, "file incompleto accettato"
page.on_message({"type": "set_lang", "lang": "en"}); assert m._page_language() == "en" and page.get_name() == "Foto in sagoma"
page.on_message({"type": "set_prefs", "prefs": {"p": '{"mode":"muro","x":"</script>"}', "dia": "5", "n": 3}})
assert m._load_prefs() == {"p": '{"mode":"muro","x":"</script>"}', "dia": "5"}, m._load_prefs()
assert "</script>" not in page.get_ui().split("prefs=")[1].split(",handler")[0]
open(m._prefs_file(), "w").write("{rotto"); assert m._load_prefs() == {} and page.get_ui()
page.on_message({"type": "set_prefs", "prefs": {"p": '{"mode":"vassoio","fmt":"A4","vassoio":{"depth":17,"wall":null},"muro":{"lip":33}}', "dia": "5.5"}})
ui = page.get_ui()
host = """<script>window.GOT={parts:[],log:[]};let H;window.orca={onMessage:f=>H=f,postMessage:m=>{GOT.log.push(m.type+(m.url||m.lang||''));if(m.type==='set_prefs')GOT.prefs=m.prefs;if(m.type==='stl_begin')GOT.meta=m;if(m.type==='stl_chunk')GOT.parts.push(atob(m.data));
if(m.type==='stl_end')setTimeout(()=>H({type:'placed',id:m.id,ok:true,path:'x'}),50);else if(m.id)setTimeout(()=>H({type:'stl_ack',id:m.id}),5);}};</script>"""
with open(os.path.join(ROOT, "prove", "guscio.html"), "w", encoding="utf-8") as f: f.write(ui.replace("<head>", "<head>" + host, 1))
print("PLUGIN OK")
