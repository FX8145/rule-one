import argparse
import ctypes
import ipaddress
import json
import re
import socket
import sys
import threading
import urllib.request
import webbrowser
from pathlib import Path

import waitress

from server import backup, create_app

BACKUP = Path.home() / "Rule One backup"
PORT = 4780


def already_running(url):
    try:
        socket.create_connection(("127.0.0.1", int(url.rsplit(":", 1)[1])), timeout=.3).close()
        with urllib.request.urlopen(url + "/api/ping", timeout=2) as r:
            said = json.load(r)
            return said if said.get("app") == "trading-journal" else None
    except (OSError, ValueError):
        return None


def wifi_address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))
        except OSError:
            return None
        found = s.getsockname()[0]
    return found if ipaddress.ip_address(found).is_private and not found.startswith("127.") else None


def phone_help(port, phone, running):
    if not phone:
        return "\n\n  ON YOUR PHONE\n  Not now: this laptop is not connected to Wi-Fi.\n  Connect it, close this window, and start the journal again.\n"
    if running and running.get("phone") != phone:
        return "\n\n  ON YOUR PHONE\n  The Wi-Fi has changed. Close the other black window, and start the journal again.\n"
    return f"\n\n  ON YOUR PHONE\n  1. Connect the phone to the same Wi-Fi as this laptop\n  2. Open the browser and type:  http://{phone}:{port}\n"


def bring_forward(name):
    if sys.platform != "win32":
        return False
    u, found = ctypes.windll.user32, []
    u.GetForegroundWindow.restype = ctypes.c_void_p
    title = re.compile(re.escape(name) + r"( is offline)?( and \d+ more pages?)? [-\u2013\u2014] .*(Chrome|Edge|Firefox|Brave|Opera|Vivaldi)$")

    @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
    def look(window, _):
        text = ctypes.create_unicode_buffer(400)
        u.GetWindowTextW(ctypes.c_void_p(window), text, 400)
        if u.IsWindowVisible(ctypes.c_void_p(window)) and title.match(text.value.replace("\u200b", "")):
            found.append(window)
        return not found

    u.EnumWindows(look, None)
    if not found:
        return False
    window = ctypes.c_void_p(found[0])
    if u.IsIconic(window):
        u.ShowWindow(window, 9)
    u.SetForegroundWindow(window)
    if u.GetForegroundWindow() != found[0]:
        maximized = u.IsZoomed(window)
        u.ShowWindow(window, 6)
        u.ShowWindow(window, 3 if maximized else 9)
    return True


def show(url, name, tab_is_open):
    if not (tab_is_open() and bring_forward(name)):
        webbrowser.open(url)


def main():
    p = argparse.ArgumentParser(description="Rule One, a trading journal")
    p.add_argument("--open", action="store_true", help="open the journal in the browser")
    p.add_argument("--phone", action="store_true", help="also answer a phone on the same Wi-Fi")
    p.add_argument("--port", type=int, default=PORT)
    p.add_argument("--data", help="folder for the database and charts (default: data)")
    p.add_argument("--backup", help="folder for the silent copy (default: Rule One backup in your user folder; none with --data)")
    p.add_argument("--downloads", help="folder for exported files (default: your Downloads folder)")
    a = p.parse_args()
    url, name = f"http://127.0.0.1:{a.port}", "Rule One"
    running, phone = already_running(url), wifi_address() if a.phone else None
    on_phone = phone_help(a.port, phone, running) if a.phone else ""
    if running:
        print(f"The journal is already running at {url}{on_phone}")
        if a.open:
            show(url, name, lambda: running.get("page"))
        return
    app = create_app(a.data, a.downloads, "journal_session" if a.port == PORT else f"journal_session_{a.port}", phone)
    copies = Path(a.backup).resolve() if a.backup else None if a.data else BACKUP
    if copies:
        backup.start(app.config["DATA"], copies)
    if a.open:
        threading.Thread(target=show, args=(url, name, lambda: app.config["PAGE"].wait(1.5)), daemon=True).start()
    print(f"Rule One is running at {url}{on_phone}\nKeep this window open while you use it. Close it to stop." + (f"\nA copy of your trades is kept in {copies}" if copies else ""), flush=True)
    try:
        waitress.serve(app, listen=" ".join(f"{x}:{a.port}" for x in ("127.0.0.1", phone) if x), threads=8, ident=None)
    except OSError as e:
        sys.exit(f"Port {a.port} is used by another program: {e}")


if __name__ == "__main__":
    main()
