(function () {
    "use strict";

    var csInterface = new CSInterface();
    var hasNode = typeof window.require === "function";

    var banner = document.getElementById("update-banner");
    var bannerText = document.getElementById("update-banner-text");
    var btnUpdateNow = document.getElementById("btn-update-now");
    var btnDismissUpdate = document.getElementById("btn-dismiss-update");
    var btnCheckUpdate = document.getElementById("btn-check-update");
    var versionLabel = document.getElementById("app-version-label");

    var currentVersion = "1.0.0";
    var repoSlug = "L9c25/keybind-mouse-studio";
    var latestRelease = null;
    var isUpdating = false;

    function getExtDir() {
        try {
            var p = csInterface.getSystemPath(SystemPath.EXTENSION);
            if (p && p.indexOf("file:///") === 0) p = p.slice(8);
            return decodeURIComponent(p);
        } catch (e) {
            return "";
        }
    }

    function loadLocalMeta() {
        if (!hasNode) return;
        try {
            var fs = window.require("fs");
            var path = window.require("path");
            var vPath = path.join(getExtDir(), "version.json");
            if (fs.existsSync(vPath)) {
                var meta = JSON.parse(fs.readFileSync(vPath, "utf8"));
                if (meta.version) currentVersion = String(meta.version).replace(/^v/i, "");
                if (meta.repo) repoSlug = String(meta.repo);
            }
        } catch (e) {}
        if (versionLabel) versionLabel.textContent = "v" + currentVersion;
    }

    function compareSemver(a, b) {
        var pa = String(a || "0.0.0").replace(/^v/i, "").split(".").map(Number);
        var pb = String(b || "0.0.0").replace(/^v/i, "").split(".").map(Number);
        for (var i = 0; i < 3; i++) {
            var na = pa[i] || 0;
            var nb = pb[i] || 0;
            if (na > nb) return 1;
            if (na < nb) return -1;
        }
        return 0;
    }

    function setGlobalStatus(msg, mode) {
        if (typeof window.KMS_setStatus === "function") {
            window.KMS_setStatus(msg, mode);
        }
    }

    function httpsGetJson(url, cb) {
        var https = window.require("https");
        var req = https.get(url, {
            headers: {
                "User-Agent": "KeybindMouseStudio/" + currentVersion,
                "Accept": "application/vnd.github+json"
            }
        }, function (res) {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                httpsGetJson(res.headers.location, cb);
                return;
            }
            var chunks = [];
            res.on("data", function (d) { chunks.push(d); });
            res.on("end", function () {
                if (res.statusCode !== 200) {
                    cb(new Error("GitHub HTTP " + res.statusCode));
                    return;
                }
                try {
                    cb(null, JSON.parse(Buffer.concat(chunks).toString("utf8")));
                } catch (e) {
                    cb(e);
                }
            });
        });
        req.on("error", function (err) { cb(err); });
        req.setTimeout(10000, function () {
            req.destroy();
            cb(new Error("Connection timed out"));
        });
    }

    function downloadFile(url, destPath, onProgress, cb) {
        var https = window.require("https");
        var fs = window.require("fs");

        var req = https.get(url, {
            headers: { "User-Agent": "KeybindMouseStudio/" + currentVersion }
        }, function (res) {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                downloadFile(res.headers.location, destPath, onProgress, cb);
                return;
            }
            if (res.statusCode !== 200) {
                cb(new Error("Download failed (HTTP " + res.statusCode + ")"));
                return;
            }
            var total = parseInt(res.headers["content-length"] || "0", 10);
            var received = 0;
            var file = fs.createWriteStream(destPath);
            res.on("data", function (chunk) {
                received += chunk.length;
                if (total > 0 && onProgress) {
                    onProgress(Math.min(99, Math.round((received / total) * 100)));
                }
            });
            res.pipe(file);
            file.on("finish", function () {
                file.close(function () { cb(null, destPath); });
            });
            file.on("error", function (err) {
                try { fs.unlinkSync(destPath); } catch (e) {}
                cb(err);
            });
        });
        req.on("error", function (err) { cb(err); });
        req.setTimeout(60000, function () {
            req.destroy();
            cb(new Error("Download timed out"));
        });
    }

    function pickDownloadUrl(release) {
        var assets = release.assets || [];
        var i;
        // Prefer lightweight update archive for instant updates
        for (i = 0; i < assets.length; i++) {
            if (/update.*\.zip$/i.test(assets[i].name)) {
                return assets[i].browser_download_url;
            }
        }
        // Fallback to any .zip release asset
        for (i = 0; i < assets.length; i++) {
            if (/\.zip$/i.test(assets[i].name)) {
                return assets[i].browser_download_url;
            }
        }
        return release.zipball_url || null;
    }

    function findPluginRoot(dir, depth) {
        var fs = window.require("fs");
        var path = window.require("path");
        if (depth > 4) return null;
        if (fs.existsSync(path.join(dir, "CSXS", "manifest.xml"))) {
            return dir;
        }
        var entries = fs.readdirSync(dir);
        for (var i = 0; i < entries.length; i++) {
            var full = path.join(dir, entries[i]);
            try {
                if (fs.statSync(full).isDirectory()) {
                    var found = findPluginRoot(full, depth + 1);
                    if (found) return found;
                }
            } catch (e) {}
        }
        return null;
    }

    function copyRecursiveOverwrite(srcDir, dstDir) {
        var fs = window.require("fs");
        var path = window.require("path");
        if (!fs.existsSync(dstDir)) fs.mkdirSync(dstDir, { recursive: true });
        var entries = fs.readdirSync(srcDir);
        for (var i = 0; i < entries.length; i++) {
            var name = entries[i];
            var s = path.join(srcDir, name);
            var d = path.join(dstDir, name);
            var st = fs.statSync(s);
            if (st.isDirectory()) {
                copyRecursiveOverwrite(s, d);
            } else {
                fs.copyFileSync(s, d);
            }
        }
    }

    function rmRecursiveSafe(target) {
        var fs = window.require("fs");
        try {
            if (fs.rmSync) {
                fs.rmSync(target, { recursive: true, force: true });
            }
        } catch (e) {}
    }

    function checkForUpdates(manual) {
        if (!hasNode) {
            if (manual) setGlobalStatus("Auto-update requires Node.js enabled in CEP.", "error");
            return;
        }
        if (manual) {
            setGlobalStatus("Checking GitHub for updates...", "busy");
            if (btnCheckUpdate) btnCheckUpdate.disabled = true;
        }
        var apiUrl = "https://api.github.com/repos/" + repoSlug + "/releases/latest";
        httpsGetJson(apiUrl, function (err, release) {
            if (btnCheckUpdate) btnCheckUpdate.disabled = false;
            if (err || !release || !release.tag_name) {
                if (manual) setGlobalStatus("Could not check for updates.", "error");
                return;
            }
            var remoteVer = String(release.tag_name).replace(/^v/i, "");
            if (compareSemver(remoteVer, currentVersion) > 0) {
                latestRelease = release;
                if (bannerText) bannerText.textContent = "Update v" + remoteVer + " available";
                if (banner) banner.classList.remove("hidden");
                if (manual) setGlobalStatus("New version v" + remoteVer + " available!", "ok");
            } else {
                if (manual) setGlobalStatus("Up to date (v" + currentVersion + ")", "ok");
            }
        });
    }

    function installLatestUpdate() {
        if (!hasNode || !latestRelease || isUpdating) return;
        var dlUrl = pickDownloadUrl(latestRelease);
        if (!dlUrl) {
            setGlobalStatus("No downloadable package in release.", "error");
            return;
        }

        isUpdating = true;
        var os = window.require("os");
        var path = window.require("path");
        var cp = window.require("child_process");
        var remoteVer = String(latestRelease.tag_name).replace(/^v/i, "");
        var tmpZip = path.join(os.tmpdir(), "kms-update-" + remoteVer + ".zip");
        var tmpDir = path.join(os.tmpdir(), "kms-update-extract-" + remoteVer);
        var extDir = getExtDir();

        if (btnUpdateNow) {
            btnUpdateNow.disabled = true;
            btnUpdateNow.textContent = "Downloading...";
        }
        setGlobalStatus("Downloading v" + remoteVer + "...", "busy");

        downloadFile(dlUrl, tmpZip, function (pct) {
            if (btnUpdateNow) btnUpdateNow.textContent = pct + "%";
        }, function (dlErr) {
            if (dlErr) {
                isUpdating = false;
                if (btnUpdateNow) {
                    btnUpdateNow.disabled = false;
                    btnUpdateNow.textContent = "Update";
                }
                setGlobalStatus("Update download failed: " + dlErr.message, "error");
                return;
            }

            if (btnUpdateNow) btnUpdateNow.textContent = "Installing...";
            setGlobalStatus("Extracting & installing v" + remoteVer + "...", "busy");
            rmRecursiveSafe(tmpDir);

            var psCmd = 'Expand-Archive -LiteralPath "' + tmpZip.replace(/"/g, '""') +
                '" -DestinationPath "' + tmpDir.replace(/"/g, '""') + '" -Force';

            cp.exec('powershell -NoProfile -ExecutionPolicy Bypass -Command "' + psCmd.replace(/"/g, '\\"') + '"', function (exErr) {
                if (exErr) {
                    isUpdating = false;
                    if (btnUpdateNow) {
                        btnUpdateNow.disabled = false;
                        btnUpdateNow.textContent = "Update";
                    }
                    setGlobalStatus("Failed to extract update.", "error");
                    return;
                }

                try {
                    var pluginRoot = findPluginRoot(tmpDir, 0);
                    if (!pluginRoot) throw new Error("Invalid update archive (missing manifest.xml)");
                    copyRecursiveOverwrite(pluginRoot, extDir);
                    rmRecursiveSafe(tmpZip);
                    rmRecursiveSafe(tmpDir);

                    if (bannerText) bannerText.textContent = "Updated to v" + remoteVer + "! Reloading...";
                    if (btnUpdateNow) btnUpdateNow.textContent = "Done";
                    setGlobalStatus("✓ Updated to v" + remoteVer + "! Reloading panel...", "ok");

                    setTimeout(function () {
                        window.location.reload();
                    }, 1200);
                } catch (copyErr) {
                    isUpdating = false;
                    if (btnUpdateNow) {
                        btnUpdateNow.disabled = false;
                        btnUpdateNow.textContent = "Update";
                    }
                    setGlobalStatus("Install failed: " + copyErr.message, "error");
                }
            });
        });
    }

    if (btnUpdateNow) btnUpdateNow.addEventListener("click", installLatestUpdate);
    if (btnDismissUpdate) {
        btnDismissUpdate.addEventListener("click", function () {
            if (banner) banner.classList.add("hidden");
        });
    }
    if (btnCheckUpdate) {
        btnCheckUpdate.addEventListener("click", function () {
            checkForUpdates(true);
        });
    }

    loadLocalMeta();
    // Silent check 2.5s after panel opens
    setTimeout(function () {
        checkForUpdates(false);
    }, 2500);
})();
