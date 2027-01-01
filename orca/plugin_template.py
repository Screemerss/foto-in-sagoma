# -*- coding: utf-8 -*-
# /// script
# requires-python = ">=3.12"
# dependencies = []
#
# [tool.orcaslicer.plugin]
# name = "Photo to Outline · Foto in sagoma"
# description = "Photograph a flat object on an A4 sheet and get its outline in millimetres: a copy of the part, a fitted tray or a wall holder, straight on the plate. Works offline, the photo never leaves your computer. English / Italiano. Free and open source (MIT) by ScreemersSoftware: https://github.com/Screemerss/foto-in-sagoma"
# author = "ScreemersSoftware"
# version = "__VERSION__"
# ///
"""Photo to Outline for OrcaSlicer, by ScreemersSoftware (MIT licence).

GENERATED FILE: edit index.html, motore.js or orca/plugin_template.py and run
orca/build_orca_plugin.py.

Registers two capabilities that show the same page:
  * a tab in the main window (Pages capability)
  * a floating window, opened with Run in the Plugins dialog (Script capability)

The page builds the STL in JavaScript and sends it here in chunks; the file is
written to this plugin's storage folder and loaded onto the plate of the
running OrcaSlicer window (Windows), or saved in Downloads (macOS / Linux).

Bundles three.js r147 and OrbitControls (MIT, (c) 2010-2022 three.js authors).
"""

import base64
import json
import os
import re
import sys
import threading
import time

import orca

KOFI_URL = "https://ko-fi.com/screemerss"
REPO_URL = "https://github.com/Screemerss/foto-in-sagoma"
LINKS = (KOFI_URL, REPO_URL)
WINDOWS = sys.platform.startswith("win")
KEEP_FILES = 40


def _log(*parts):
    print("[Photo to Outline]", *parts, file=sys.stderr, flush=True)


_STORAGE = None


def _remember_storage():
    """orca.host.plugin.storage() only answers inside a plugin callback
    (get_ui, execute, on_message of a page), so it is read there and kept."""
    global _STORAGE
    if _STORAGE is None:
        try:
            _STORAGE = str(orca.host.plugin.storage())
        except Exception as exc:
            _log("storage:", exc)


def _out_dir():
    _remember_storage()
    base = _STORAGE or os.path.join(__import__("tempfile").gettempdir(), "photo_to_outline")
    d = os.path.join(base, "stl")
    os.makedirs(d, exist_ok=True)
    return d


def _downloads_dir():
    """The user's Downloads folder, or "" when there is none. The translated names are for
    Linux; its user-dirs file is not read because OrcaSlicer blocks paths containing "conf"."""
    home = os.path.expanduser("~")
    names = ("Downloads", "Download", "Scaricati", "Descargas", "Transferências", "Téléchargements", "Pobrane")
    for d in [os.environ.get("XDG_DOWNLOAD_DIR", "")] + [os.path.join(home, n) for n in names]:
        if d and os.path.isdir(d):
            return d
    return ""


def _write_new(folder, name, data):
    """Write without ever replacing a file that is already there; returns the path."""
    path = os.path.join(folder, name)
    if os.path.exists(path):
        path = "%s-%s.stl" % (path[:-4], time.strftime("%Y%m%d-%H%M%S"))
    with open(path, "xb") as f:
        f.write(data)
    return path


def _safe_name(name):
    name = os.path.basename(str(name or "outline.stl"))
    name = re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("._") or "outline"
    if not name.lower().endswith(".stl"):
        name += ".stl"
    return name[:120]


def _prune(folder):
    try:
        files = sorted((os.path.join(folder, f) for f in os.listdir(folder) if f.lower().endswith(".stl")),
                       key=os.path.getmtime)
        for old in files[:-KEEP_FILES]:
            os.remove(old)
    except OSError as exc:
        _log("prune:", exc)


_LANG = None


def _data_dir():
    """OrcaSlicer's data folder: the parent of the orca_plugins folder this file is in."""
    d = os.path.dirname(os.path.abspath(__file__))
    while d and os.path.basename(d) != "orca_plugins":
        up = os.path.dirname(d)
        if up == d:
            return ""
        d = up
    return os.path.dirname(d)


def _language_from_conf():
    conf = os.path.join(_data_dir(), "OrcaSlicer.conf")
    with open(conf, encoding="utf-8", errors="replace") as f:
        m = re.search(r'"language"\s*:\s*"([^"]*)"', f.read())
    return m.group(1) if m else ""


def _language():
    global _LANG
    if _LANG is None:
        lang = ""
        for get in (lambda: orca.host.app_info().get("language"),
                    lambda: orca.get_language(),
                    lambda: orca.host.app_language(),
                    _language_from_conf):
            try:
                lang = str(get() or "")
            except Exception:
                continue
            if lang:
                break
        if not lang:
            return "en"  # not known yet: ask again next time
        _log("OrcaSlicer language:", repr(lang))
        _LANG = "it" if lang.lower().startswith("it") else "en"
    return _LANG


# -- loading a file onto the plate of this OrcaSlicer window -------------------
def _place_on_plate(path):
    """Return None when the file was handed to OrcaSlicer, otherwise the reason."""
    if not WINDOWS:
        return "not supported on this system"
    import ctypes
    from ctypes import wintypes

    user32 = ctypes.WinDLL("user32", use_last_error=True)
    WM_COPYDATA = 0x004A

    class COPYDATASTRUCT(ctypes.Structure):
        _fields_ = [("dwData", ctypes.c_size_t), ("cbData", wintypes.DWORD), ("lpData", ctypes.c_void_p)]

    enum_proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    user32.EnumWindows.argtypes = (enum_proc, wintypes.LPARAM)
    user32.GetClassNameW.argtypes = (wintypes.HWND, wintypes.LPWSTR, ctypes.c_int)
    user32.GetPropW.argtypes = (wintypes.HWND, wintypes.LPCWSTR)
    user32.GetPropW.restype = wintypes.HANDLE
    user32.GetWindowThreadProcessId.argtypes = (wintypes.HWND, ctypes.POINTER(wintypes.DWORD))
    user32.SendMessageW.argtypes = (wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)
    user32.SendMessageW.restype = ctypes.c_ssize_t

    pid_self = os.getpid()
    hits = []

    def each(hwnd, _):
        cls = ctypes.create_unicode_buffer(64)
        user32.GetClassNameW(hwnd, cls, 64)
        if cls.value == "wxWindowNR" and user32.GetPropW(hwnd, "Instance_Hash_Major"):
            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value == pid_self:
                hits.append(hwnd)
                return False
        return True

    callback = enum_proc(each)
    user32.EnumWindows(callback, 0)
    if not hits:
        return "OrcaSlicer main window not found"
    # the first element stands for the executable, as on a command line
    text = ctypes.create_unicode_buffer("orca-slicer;" + path)
    data = COPYDATASTRUCT(1, ctypes.sizeof(text), ctypes.cast(text, ctypes.c_void_p))
    user32.SendMessageW(hits[0], WM_COPYDATA, 0, ctypes.addressof(data))
    return None


def _open_link(url):
    if url not in LINKS:
        return
    if WINDOWS:
        os.startfile(url)  # a fixed URL from LINKS
    else:
        import webbrowser
        webbrowser.open(url)


# -- messages from the page --------------------------------------------------
class _Core:
    def _init_core(self):
        self._jobs = {}

    def _handle(self, m, reply):
        if not isinstance(m, dict):
            return
        kind = m.get("type")
        try:
            if kind == "stl_begin":
                self._jobs[m["id"]] = {"name": _safe_name(m.get("name")), "size": int(m.get("size", 0)), "parts": []}
                reply({"type": "stl_ack", "id": m["id"]})
            elif kind == "stl_chunk":
                self._jobs[m["id"]]["parts"].append(base64.b64decode(m.get("data", "")))
                reply({"type": "stl_ack", "id": m["id"]})
            elif kind == "stl_end":
                self._finish(m, reply)
            elif kind == "set_lang":
                _save_language(m.get("lang"))
            elif kind == "set_prefs":
                _save_prefs(m.get("prefs"))
            elif kind == "open_url":
                _open_link(m.get("url"))
        except Exception as exc:
            _log("message", kind, "failed:", exc)
            if "id" in m:
                self._jobs.pop(m.get("id"), None)
                reply({"type": "placed", "id": m.get("id"), "ok": False, "path": "", "error": str(exc)})

    def _finish(self, m, reply):
        job = self._jobs.pop(m["id"])
        data = b"".join(job["parts"])
        if job["size"] and len(data) != job["size"]:
            raise ValueError("incomplete file: %d of %d bytes" % (len(data), job["size"]))
        if not WINDOWS:
            self._save_for_import(m["id"], job["name"], data, reply)
            return
        folder = _out_dir()
        path = _write_new(folder, job["name"], data)
        _prune(folder)

        def work():
            time.sleep(0.4)  # let the UI thread return from on_message first
            try:
                problem = _place_on_plate(path)
            except Exception as exc:
                problem = str(exc)
            if problem:
                _log("placing", path, "failed:", problem)
            try:
                reply({"type": "placed", "id": m["id"], "ok": problem is None, "path": path, "error": problem or ""})
            except Exception as exc:
                _log("reply failed:", exc)

        threading.Thread(target=work, name="photo-to-outline-place", daemon=True).start()

    def _save_for_import(self, job_id, name, data, reply):
        """macOS / Linux: save in Downloads, where the user can find the file.
        OrcaSlicer asks the user before a plugin writes there; this runs in the message
        callback, not in a thread, so that it can. After a No the plugin's folder is used."""
        folder = _downloads_dir()
        if folder:
            try:
                path = _write_new(folder, name, data)
                reply({"type": "placed", "id": job_id, "ok": False, "saved": "downloads", "path": path})
                return
            except OSError as exc:  # PermissionError: the user said no
                _log("Downloads:", exc)
        folder = _out_dir()
        path = _write_new(folder, name, data)
        _prune(folder)
        reply({"type": "placed", "id": job_id, "ok": False, "saved": "plugin", "path": path})


ICON_SVG = r"""__ICON__"""


def _icon_path():
    """The tab icon, written next to this file (inside OrcaSlicer's data folder)."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "photo_to_outline_icon.svg")
    try:
        if not os.path.exists(path):
            with open(path, "w", encoding="utf-8") as f:
                f.write(ICON_SVG)
        return path
    except OSError as exc:
        _log("icon:", exc)
        return ""


def _lang_file():
    _remember_storage()
    return os.path.join(_STORAGE, "language.txt") if _STORAGE else ""


def _page_language():
    """The language picked with the button in the page, else OrcaSlicer's.
    Not used for the tab name: OrcaSlicer identifies the tab by its name."""
    try:
        with open(_lang_file(), encoding="utf-8") as f:
            lang = f.read().strip()
        if lang in ("it", "en"):
            return lang
    except OSError:
        pass
    return _language()


def _save_language(lang):
    path = _lang_file()
    if lang in ("it", "en") and path:
        with open(path, "w", encoding="utf-8") as f:
            f.write(lang)


def _prefs_file():
    _remember_storage()
    return os.path.join(_STORAGE, "settings.json") if _STORAGE else ""


def _clean_prefs(prefs):
    """Only short texts, as the page writes them."""
    if not isinstance(prefs, dict):
        return {}
    return {k: v for k, v in list(prefs.items())[:20]
            if isinstance(k, str) and isinstance(v, str) and len(k) < 40 and len(v) < 4000}


def _load_prefs():
    try:
        with open(_prefs_file(), encoding="utf-8") as f:
            return _clean_prefs(json.load(f))
    except (OSError, ValueError):  # not saved yet, or damaged: start from the defaults
        return {}


def _save_prefs(prefs):
    path = _prefs_file()
    if path:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(_clean_prefs(prefs), f)


def _page():
    app = json.dumps(PAGE, ensure_ascii=False).replace("<", "\\u003c")
    lang = json.dumps(_page_language())
    prefs = json.dumps(_load_prefs()).replace("<", "\\u003c")
    return SHELL.replace("/*ORCA_PREFS*/", prefs, 1).replace("/*ORCA_PLATE*/", json.dumps(WINDOWS), 1).replace("/*ORCA_LANG*/", lang, 1).replace("/*ORCA_APP*/", app, 1)


_PAGES = getattr(orca, "pages", None)
_PAGE_BASE = getattr(_PAGES, "PagesPluginCapabilityBase", None)

if _PAGE_BASE is not None:
    class OutlinePage(_PAGE_BASE, _Core):
        def __init__(self):
            super().__init__()
            self._init_core()

        def get_name(self):
            return "Photo to Outline" if _language() == "en" else "Foto in sagoma"

        def get_icon(self):
            return _icon_path()

        def get_ui(self):
            return _page()

        def on_message(self, message):
            self._handle(message, self.post_message)
else:
    OutlinePage = None


class OutlineWindow(orca.script.ScriptPluginCapabilityBase, _Core):
    def __init__(self):
        super().__init__()
        self._init_core()
        self._win = None

    def get_name(self):
        return "Photo to Outline"

    def execute(self):
        _remember_storage()
        try:
            if self._win is not None and self._win.is_open():
                return orca.ExecutionResult.success("The Photo to Outline is already open.")
        except Exception:
            self._win = None
        try:
            self._win = orca.host.ui.create_window(
                html=_page(), title="Photo to Outline · Foto in sagoma",
                on_message=lambda msg: self._handle(msg, self._post),
                on_close=self._closed)
        except Exception as exc:
            return orca.ExecutionResult.failure(orca.PluginResult.RecoverableError,
                                                "Could not open the Photo to Outline: %s" % exc)
        return orca.ExecutionResult.success("Photo to Outline opened.")

    def _closed(self, *_):
        self._win = None

    def _post(self, payload):
        try:
            if self._win is not None:
                self._win.post(payload)
        except Exception as exc:
            _log("post failed:", exc)


@orca.plugin
class OutlinePlugin(orca.base):
    def register_capabilities(self):
        try:
            orca.request_permissions(threading=True, process=list(LINKS) if WINDOWS else [])
        except Exception as exc:
            _log("permissions:", exc)
        if OutlinePage is not None:
            orca.register_capability(OutlinePage)
        orca.register_capability(OutlineWindow)


SHELL = r"""__SHELL__"""

PAGE = r"""__PAGE__"""
