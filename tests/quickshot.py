#!/usr/bin/env python3
"""Final visual verification: fixed 10x10 board during play, injected
houses/hotel/mortgage state, and a 375px mobile view of the same board."""
import subprocess, time, os, json
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8032
subprocess.run(f"pkill -f 'node server/index.js --port {PORT}'", shell=True)
subprocess.run("pkill -f 'node-seat.*--tag qs' || true", shell=True)
time.sleep(0.6)
subprocess.Popen(f'cd "{ROOT}" && node server/index.js --port {PORT} > /tmp/server_qs.log 2>&1 &', shell=True)
time.sleep(1.0)
subprocess.run("rm -f /tmp/node_seat_room.txt", shell=True)
subprocess.Popen(f'cd "{ROOT}" && NSEAT_PORT=8032 node tests/node-seat.js --tag qs --host --greedy --name \'Host\' --delay 350 --startdelay 9000 > /tmp/qs.log 2>&1 &', shell=True)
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
    # wait for playing state (host starts at ~9s)
    phase = None
    for _ in range(40):
        phase = pg.evaluate("() => window.App && window.App.state ? window.App.state.phase : null")
        if phase == 'playing':
            break
        time.sleep(0.4)
    print("phase:", phase)
    time.sleep(4.0)  # let a couple of turns play for pawns/log
    pg.screenshot(path="/tmp/shots/11_board_fixed_10x10.png")
    print("shot 11 saved")
    st = pg.evaluate("() => JSON.stringify({rev: window.App.state.revision, seats: window.App.state.seats.map(s=>({pos:s.pos}))})")
    print("state:", st[:160])
    # injected rich state: houses, hotel, mortgage, 4 pawns sharing tiles
    pg.evaluate("""() => {
      const s = JSON.parse(JSON.stringify(window.App.state));
      s.seats.forEach((x, i) => { x.bankrupt = false; x.pos = [19, 5, 5, 24][i] !== undefined ? [19, 5, 5, 24][i] : x.pos; });
      s.props[1].owner = 0; s.props[1].houses = 2;
      s.props[5].owner = 0; s.props[5].houses = 3;
      s.props[11].owner = 0; s.props[11].hotel = true;
      s.props[30].owner = 1; s.props[30].mortgaged = true;
      s.turn = 0; s.turnPhase = 'preRoll';
      window.App.state = s;
      window.Board.render(s);
    }""")
    time.sleep(0.8)
    pg.screenshot(path="/tmp/shots/12_board_houses_fixed.png")
    print("shot 12 saved")
    # mobile view of the same board
    pg.set_viewport_size({"width": 375, "height": 812})
    time.sleep(0.8)
    pg.screenshot(path="/tmp/shots/13_mobile_board.png")
    print("shot 13 saved")
    # horizontal overflow check at 375px
    overflow = pg.evaluate("() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2")
    print("mobile horizontal overflow:", overflow)
    b.close()
print("DONE")
