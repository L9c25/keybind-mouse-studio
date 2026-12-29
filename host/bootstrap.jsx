// Auto-selects the right host engine (After Effects vs Premiere Pro)
(function () {
    try {
        var dir = new File($.fileName).parent.fsName.replace(/\\/g, "/");
        var appName = "";
        try { appName = String(BridgeTalk.appName || "").toLowerCase(); } catch (e) {}
        if (appName.indexOf("premiere") !== -1) {
            $.evalFile(dir + "/ppro.jsx");
        } else {
            $.evalFile(dir + "/index.jsx");
        }
    } catch (err) {}
})();
