// KWin script for the OtakuSoul desktop pet under KDE Wayland (loaded by `kwin_bridge.rs`).
// A Wayland client cannot see the pointer over other programs nor the other windows; KWin can.
// This script reports them to the app over D-Bus: pointer, active window (fullscreen or not, its
// program's name for the pet's ignore list) and the windows top to bottom; and it moves a window
// a little when the pet kicks it (asked for by the app, `TakeNudge`). Only geometry, ids and the
// program's name leave KWin, never titles or content.
// Placeholders are filled in by the app: the service of this app instance, its process id and
// this script's plugin name.
var SERVICE = "%SERVICE%";
var OWN_PID = %PID%;
var PLUGIN = "%PLUGIN%";
var PET_CAPTION = "OtakuSoul Pet";

function send(method, data) {
    callDBus(SERVICE, "/Pet", "org.otakusoul.Pet", method, JSON.stringify(data));
}

function isPet(w) {
    return w.pid === OWN_PID && w.caption === PET_CAPTION;
}

function onCurrentDesktop(w) {
    return w.onAllDesktops || w.desktops.indexOf(workspace.currentDesktop) >= 0;
}

// Whether the pet may not move this window: fullscreen, maximised (fills the work area) or fixed.
// On a KWin that lacks something here it counts as fixed, so the edges are still reported.
function fixed(w) {
    try {
        if (w.fullScreen || !w.moveable) return true;
        var g = w.frameGeometry;
        var area = workspace.clientArea(KWin.MaximizeArea, w);
        return g.x <= area.x && g.y <= area.y && g.x + g.width >= area.x + area.width && g.y + g.height >= area.y + area.height;
    } catch (e) {
        return true;
    }
}

// Normal windows and dialogs the pet could stand on, top to bottom: [id, x, y, width, height, fixed].
function windows() {
    var list = workspace.stackingOrder;
    var out = [];
    for (var i = list.length - 1; i >= 0; i--) {
        var w = list[i];
        if (w.deleted || w.minimized || w.hidden || isPet(w) || !onCurrentDesktop(w)) continue;
        if (!w.normalWindow && !w.dialog) continue;
        var g = w.frameGeometry;
        out.push([String(w.internalId), Math.round(g.x), Math.round(g.y), Math.round(g.width), Math.round(g.height), fixed(w)]);
    }
    return out;
}

function screen() {
    var w = workspace.activeWindow;
    if (!w || isPet(w)) return [false, "", ""];
    // The app's own main window is no program to ignore (as on Windows).
    var program = w.pid === OWN_PID ? "" : String(w.resourceClass || "");
    return [!!w.fullScreen, String(w.internalId), program];
}

// The pet kicked the window it stands on: [id, dx] in logical pixels, "" when nothing waits.
function nudge(json) {
    if (!json) return;
    try {
        move(JSON.parse(json));
    } catch (e) {
        // A kick that fails is lost; the reports go on.
    }
}

function move(ask) {
    var list = workspace.stackingOrder;
    for (var i = 0; i < list.length; i++) {
        var w = list[i];
        if (String(w.internalId) !== ask[0] || w.deleted || w.minimized || fixed(w)) continue;
        var g = w.frameGeometry;
        w.frameGeometry = { x: g.x + ask[1], y: g.y, width: g.width, height: g.height };
        return;
    }
}

var lastCursor = "";
var lastWindows = "";
var lastScreen = "";
var tick = 0;

var timer = new QTimer();
timer.interval = 33;
timer.timeout.connect(function () {
    tick++;
    var p = workspace.cursorPos;
    var cursor = [Math.round(p.x), Math.round(p.y)];
    var key = cursor.join(",");
    if (key !== lastCursor) {
        lastCursor = key;
        send("Cursor", cursor);
    }
    if (tick % 3 !== 0) return;
    try {
        callDBus(SERVICE, "/Pet", "org.otakusoul.Pet", "TakeNudge", nudge);
    } catch (e) {
        // Asked again in 100 ms.
    }
    var list = windows();
    var listKey = JSON.stringify(list);
    if (listKey !== lastWindows) {
        lastWindows = listKey;
        send("Windows", list);
    }
    var state = screen();
    var stateKey = JSON.stringify(state);
    // Every two seconds also unchanged: tells the app that the script still runs.
    if (stateKey !== lastScreen || tick % 60 === 0) {
        lastScreen = stateKey;
        send("Screen", state);
    }
    // The app is gone (crashed or closed without unloading): stop and unload this script.
    if (tick % 60 === 0) {
        callDBus("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "NameHasOwner", SERVICE,
            function (present) {
                if (present) return;
                timer.stop();
                callDBus("org.kde.KWin", "/Scripting", "org.kde.kwin.Scripting", "unloadScript", PLUGIN);
            });
    }
});
timer.start();
