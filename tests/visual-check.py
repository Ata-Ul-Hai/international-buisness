#!/usr/bin/env python3
"""Visual check of the redesigned UI: 4-box centre, side dice/actions, premium deed cards."""
import subprocess, time, os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8032
subprocess.run(f"pkill -f 'node server/index.js --port {PORT}'", shell=True)
subprocess.run("pkill -f 'node-seat.*--tag vs' || true", shell=True)
time.sleep(0.6)
subprocess.Popen(f'cd "{ROOT}" && node server/index.js --port {PORT} > /dev/null 2>&1 &', shell=True)
time.sleep(1.0)
subprocess.run("rm -f /tmp/node_seat_room.txt", shell=True)
subprocess.Popen(f'cd "{ROOT}" && NSEAT_PORT=8032 node tests/node-seat.js --tag vs --host --greedy --name \'Host\' --delay 400 --startdelay 9000 > /dev/null 2>&1 &', shell=True)
for _ in range(25):
    if os.path.exists('/tmp/node_seat_room.txt') and open('/tmp/node_seat_room.txt').read().strip():
        break
    time.sleep(0.2)
code = open('/tmp/node_seat_room.txt').read().strip()
print("room:", code)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto(f"http://localhost:{PORT}/?room={code}")
    pg.fill("#name-input", "Viewer")
    pg.click("#btn-join")
    for _ in range(40):
        ph = pg.evaluate("() => window.App && window.App.state ? window.App.state.phase : null")
        if ph == 'playing':
            break
        time.sleep(0.4)
    print("phase:", ph)
    time.sleep(4)
    pg.evaluate("() => document.getElementById('ov-card')?.remove()")
    time.sleep(0.3)
    pg.screenshot(path="/tmp/shots/v1_board_center.png")
    print("shot v1 saved")
    # deed: country tile (canada #10)
    pg.evaluate("() => document.getElementById('ov-card')?.remove()")
    pg.click(".tile[data-tile='10']")
    time.sleep(0.5)
    pg.screenshot(path="/tmp/shots/v2_deed_country.png")
    pg.evaluate("() => document.getElementById('ov-deed')?.remove()")
    # deed: utility (railways #8? find a utility tile)
    pg.click(".tile[data-tile='33']")
    time.sleep(0.5)
    pg.screenshot(path="/tmp/shots/v3_deed_utility.png")
    pg.evaluate("() => document.getElementById('ov-deed')?.remove()")
    # deed: special (custom duty #13)
    pg.click(".tile[data-tile='13']")
    time.sleep(0.5)
    pg.screenshot(path="/tmp/shots/v4_deed_special.png")
    pg.evaluate("() => document.getElementById('ov-deed')?.remove()")
    # mobile
    pg.set_viewport_size({"width": 375, "height": 812})
    time.sleep(0.8)
    pg.screenshot(path="/tmp/shots/v5_mobile.png")
    overflow = pg.evaluate("() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2")
    print("mobile horizontal overflow:", overflow)
    b.close()
print("DONE")
