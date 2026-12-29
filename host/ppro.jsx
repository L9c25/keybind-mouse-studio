// Keybind & Mouse Studio - Adobe Premiere Pro ExtendScript Host Engine (ES3 Safe)
// Compatible with Premiere Pro CC 2020 - 2027+
// Mirrors all Keybind, Mouse, and SFX assets into <ProjectRoot>/assets/ for Dropbox & team sharing.

var KMS = (function () {
    var EXTENSION_PATH = "";

    var ROOT_BIN_NAME = "_KeybindStudio";
    var KEYS_BIN_NAME = "Keys";
    var MOUSE_BIN_NAME = "Mouse";
    var SFX_BIN_NAME = "SFX";

    var SFX_FILES = ["Key_Click_1.wav", "Key_Click_2.wav"];
    var sfxToggleIndex = 0;

    var DEFAULT_CLIP_DUR = 4.0; // seconds for newly dropped keybind/mouse clips
    var INTERP_BEZIER = 5;      // kfInterpMode_Bezier in Premiere Pro

    var PPRO_MOUSE_PNGS = {
        base:          "pm_base.png",
        left_pressed:  "pm_left_pressed.png",
        left_fx:       "pm_left_fx.png",
        right_pressed: "pm_right_pressed.png",
        right_fx:      "pm_right_fx.png",
        wheel_mouse:   "pm_wheel_mouse.png",
        wheel_fx:      "pm_wheel_fx.png",
        scroll_mouse:  "pm_scroll_mouse.png",
        scroll_up:     "pm_scroll_up.png",
        scroll_down:   "pm_scroll_down.png"
    };

    // -------------------------------------------------------------------------
    // Minimal ES3 JSON serializer
    // -------------------------------------------------------------------------
    function escStr(s) {
        return String(s)
            .replace(/\\/g, "\\\\")
            .replace(/"/g, '\\"')
            .replace(/\r/g, "\\r")
            .replace(/\n/g, "\\n")
            .replace(/\t/g, "\\t");
    }

    function toJSON(val) {
        if (val === null || typeof val === "undefined") return "null";
        var t = typeof val;
        if (t === "boolean" || t === "number") return String(val);
        if (t === "string") return '"' + escStr(val) + '"';
        if (val instanceof Array) {
            var a = [];
            for (var i = 0; i < val.length; i++) a.push(toJSON(val[i]));
            return "[" + a.join(",") + "]";
        }
        var parts = [];
        for (var k in val) {
            if (val.hasOwnProperty(k)) {
                parts.push('"' + escStr(k) + '":' + toJSON(val[k]));
            }
        }
        return "{" + parts.join(",") + "}";
    }

    function ok(data) {
        var res = data || {};
        res.ok = true;
        return toJSON(res);
    }

    function fail(msg) {
        return toJSON({ ok: false, error: String(msg) });
    }

    // -------------------------------------------------------------------------
    // Path Discovery & Project-Local <ProjectRoot>/assets/ Mirroring
    // -------------------------------------------------------------------------
    function cleanPath(p) {
        if (!p) return "";
        var s = String(p);
        if (s.indexOf("file:///") === 0) s = s.slice(8);
        try { s = decodeURIComponent(s); } catch (e) {}
        s = s.replace(/\\/g, "/").replace(/\/+$/, "");
        return s;
    }

    function setExtensionPath(p) {
        EXTENSION_PATH = cleanPath(p);
        return ok({ path: EXTENSION_PATH, assetsDir: getExtAssetsDir() });
    }

    function hasValidExtAssets(dir) {
        if (!dir) return false;
        return (new File(dir + "/ppro/tpl_normal_light.png")).exists;
    }

    function getExtAssetsDir() {
        var candidates = [];
        if (EXTENSION_PATH) candidates.push(EXTENSION_PATH + "/assets");
        try {
            if ($.fileName) {
                var f = new File($.fileName);
                if (f && f.parent && f.parent.parent) {
                    candidates.push(cleanPath(f.parent.parent.fsName) + "/assets");
                }
            }
        } catch (e1) {}
        try {
            if (Folder.userData) {
                candidates.push(cleanPath(Folder.userData.fsName) + "/Adobe/CEP/extensions/com.keybindmouse.studio/assets");
            }
        } catch (e2) {}
        try {
            if (Folder.commonFiles) {
                candidates.push(cleanPath(Folder.commonFiles.fsName) + "/Adobe/CEP/extensions/com.keybindmouse.studio/assets");
            }
        } catch (e3) {}

        for (var i = 0; i < candidates.length; i++) {
            if (hasValidExtAssets(candidates[i])) return candidates[i];
        }
        return candidates.length > 0 ? candidates[0] : "";
    }

    function getProjectAssetsFolder() {
        try {
            if (app.project && app.project.path) {
                var projFile = new File(app.project.path);
                if (projFile && projFile.parent && projFile.parent.exists) {
                    var assetsDir = new Folder(projFile.parent.fsName + "/assets");
                    if (!assetsDir.exists) assetsDir.create();
                    if (assetsDir.exists) return assetsDir;
                }
            }
        } catch (e) {}
        return null;
    }

    function getTargetAssetsDir() {
        var projAssets = getProjectAssetsFolder();
        if (projAssets) {
            return ok({ dir: cleanPath(projAssets.fsName), isProjectLocal: true });
        }
        var fallback = new Folder(getExtAssetsDir() + "/generated");
        if (!fallback.exists) fallback.create();
        return ok({ dir: cleanPath(fallback.fsName), isProjectLocal: false });
    }

    function mirrorToProjectAssets(srcFile) {
        if (!srcFile || !srcFile.exists) return srcFile;
        var projAssets = getProjectAssetsFolder();
        if (!projAssets) return srcFile;
        var dest = new File(projAssets.fsName + "/" + srcFile.name);
        if (!dest.exists || dest.length !== srcFile.length) {
            try { srcFile.copy(dest); } catch (e) {}
        }
        return dest.exists ? dest : srcFile;
    }

    function samePath(a, b) {
        return cleanPath(a).toLowerCase() === cleanPath(b).toLowerCase();
    }

    // -------------------------------------------------------------------------
    // Premiere Pro Bin / ProjectItem / Track Helpers
    // -------------------------------------------------------------------------
    function getActiveSeq() {
        if (!app.project || !app.project.activeSequence) return null;
        return app.project.activeSequence;
    }

    function makeTime(sec) {
        var t = new Time();
        t.seconds = sec;
        return t;
    }

    function findChildBin(parentItem, name) {
        if (!parentItem || !parentItem.children) return null;
        for (var i = 0; i < parentItem.children.numItems; i++) {
            var c = parentItem.children[i];
            if (c && c.type === ProjectItemType.BIN && c.name === name) return c;
        }
        return null;
    }

    function getOrCreateBin(parentItem, name) {
        var b = findChildBin(parentItem, name);
        if (b) return b;
        return parentItem.createBin(name);
    }

    function getStudioBin(subName) {
        var root = getOrCreateBin(app.project.rootItem, ROOT_BIN_NAME);
        if (!subName) return root;
        return getOrCreateBin(root, subName);
    }

    function findItemInBinByName(bin, fileName) {
        if (!bin || !bin.children) return null;
        var low = String(fileName).toLowerCase();
        for (var i = 0; i < bin.children.numItems; i++) {
            var c = bin.children[i];
            if (!c) continue;
            if (c.type === ProjectItemType.BIN) {
                var sub = findItemInBinByName(c, fileName);
                if (sub) return sub;
            } else {
                var n = String(c.name || "").toLowerCase();
                if (n === low) return c;
                try {
                    var mp = c.getMediaPath();
                    if (mp && cleanPath(mp).toLowerCase().slice(-low.length) === low) {
                        return c;
                    }
                } catch (e) {}
            }
        }
        return null;
    }

    function importOrReuseInBin(fileObj, bin) {
        if (!fileObj || !fileObj.exists) {
            throw new Error("Asset file not found: " + (fileObj ? fileObj.fsName : "null"));
        }
        var existing = findItemInBinByName(bin, fileObj.name);
        if (existing) {
            try {
                var curPath = existing.getMediaPath();
                if (!curPath || !samePath(curPath, fileObj.fsName) || existing.isOffline()) {
                    existing.changeMediaPath(fileObj.fsName, true);
                }
            } catch (eRel) {}
            return existing;
        }
        app.project.importFiles([fileObj.fsName], true, bin, false);
        var imported = findItemInBinByName(bin, fileObj.name);
        if (!imported) {
            throw new Error("Failed to import into Premiere Pro: " + fileObj.name);
        }
        return imported;
    }

    function ensureMouseProjectItem(key) {
        var fileName = PPRO_MOUSE_PNGS[key];
        if (!fileName) throw new Error("Unknown mouse PNG key: " + key);
        var srcFile = new File(getExtAssetsDir() + "/ppro/" + fileName);
        if (!srcFile.exists) throw new Error("Missing mouse asset: " + srcFile.fsName);
        var localFile = mirrorToProjectAssets(srcFile);
        return importOrReuseInBin(localFile, getStudioBin(MOUSE_BIN_NAME));
    }

    function ensureSfxProjectItem(idx) {
        var fileName = SFX_FILES[idx % SFX_FILES.length];
        var srcFile = new File(getExtAssetsDir() + "/" + fileName);
        if (!srcFile.exists) return null;
        var localFile = mirrorToProjectAssets(srcFile);
        return importOrReuseInBin(localFile, getStudioBin(SFX_BIN_NAME));
    }

    function trackIsFree(track, startSec, endSec) {
        if (!track || !track.clips) return false;
        var eps = 0.005;
        for (var i = 0; i < track.clips.numItems; i++) {
            var c = track.clips[i];
            if (!c) continue;
            var cs = c.start.seconds;
            var ce = c.end.seconds;
            if (ce > startSec + eps && cs < endSec - eps) {
                return false;
            }
        }
        return true;
    }

    function ensureVideoTrackExists(seq, trackIdx) {
        while (seq.videoTracks.numTracks <= trackIdx) {
            try {
                app.enableQE();
                var qeSeq = qe.project.getActiveSequence();
                if (qeSeq) {
                    qeSeq.addTracks(1, seq.videoTracks.numTracks, 0, 0);
                } else {
                    break;
                }
            } catch (e) {
                break;
            }
        }
        var clamped = Math.min(trackIdx, seq.videoTracks.numTracks - 1);
        return { track: seq.videoTracks[clamped], index: clamped };
    }

    function findFreeVideoTrack(seq, startSec, endSec, minIdx) {
        var startI = (typeof minIdx === "number" && minIdx >= 0) ? minIdx : 0;
        // Prefer V2+ if V1 has footage at this time
        for (var i = startI; i < seq.videoTracks.numTracks; i++) {
            if (trackIsFree(seq.videoTracks[i], startSec, endSec)) {
                return { track: seq.videoTracks[i], index: i };
            }
        }
        // Create a new video track on top
        var newIdx = seq.videoTracks.numTracks;
        return ensureVideoTrackExists(seq, newIdx);
    }

    function findFreeAudioTrack(seq, startSec, endSec) {
        // Start from A2 if A1 is occupied
        for (var i = 0; i < seq.audioTracks.numTracks; i++) {
            if (trackIsFree(seq.audioTracks[i], startSec, endSec)) {
                return { track: seq.audioTracks[i], index: i };
            }
        }
        try {
            app.enableQE();
            var qeSeq = qe.project.getActiveSequence();
            if (qeSeq) {
                qeSeq.addTracks(0, 0, 1, seq.audioTracks.numTracks);
                var idx = seq.audioTracks.numTracks - 1;
                return { track: seq.audioTracks[idx], index: idx };
            }
        } catch (e) {}
        var last = seq.audioTracks.numTracks - 1;
        return { track: seq.audioTracks[last], index: last };
    }

    function placeClipOnTrack(track, projItem, startSec, durSec) {
        var tStart = makeTime(startSec);
        track.overwriteClip(projItem, tStart);
        // Locate newly placed clip
        var placed = null;
        var bestDist = 9999;
        for (var i = 0; i < track.clips.numItems; i++) {
            var c = track.clips[i];
            if (!c) continue;
            var d = Math.abs(c.start.seconds - startSec);
            if (d < bestDist && d < 0.08) {
                bestDist = d;
                placed = c;
            }
        }
        if (placed && durSec && durSec > 0) {
            try {
                placed.end = makeTime(startSec + durSec);
            } catch (eEnd) {}
        }
        return placed;
    }

    function addSfxAtTime(seq, tSec) {
        var idx = sfxToggleIndex % SFX_FILES.length;
        sfxToggleIndex = (sfxToggleIndex + 1) % SFX_FILES.length;
        var sfxItem = ensureSfxProjectItem(idx);
        if (!sfxItem) return null;
        var freeA = findFreeAudioTrack(seq, tSec, tSec + 0.25);
        if (!freeA || !freeA.track) return null;
        return placeClipOnTrack(freeA.track, sfxItem, tSec, 0);
    }

    // -------------------------------------------------------------------------
    // Premiere Pro Motion & Opacity Component Helpers
    // -------------------------------------------------------------------------
    function getClipComponent(clip, matchName, fallbackDisplay) {
        if (!clip || !clip.components) return null;
        for (var i = 0; i < clip.components.numItems; i++) {
            var comp = clip.components[i];
            if (!comp) continue;
            if (comp.matchName === matchName || comp.displayName === fallbackDisplay) {
                return comp;
            }
        }
        return null;
    }

    function getParam(comp, matchName, fallbackDisplay, fallbackIdx) {
        if (!comp || !comp.properties) return null;
        for (var i = 0; i < comp.properties.numItems; i++) {
            var p = comp.properties[i];
            if (!p) continue;
            if (p.matchName === matchName || p.displayName === fallbackDisplay) {
                return p;
            }
        }
        if (typeof fallbackIdx === "number" && fallbackIdx < comp.properties.numItems) {
            return comp.properties[fallbackIdx];
        }
        return null;
    }

    function getMotionProps(clip) {
        var motion = getClipComponent(clip, "ADBE Motion", "Motion");
        var opacityComp = getClipComponent(clip, "ADBE Opacity", "Opacity");
        return {
            pos: getParam(motion, "ADBE Motion Position", "Position", 0),
            scale: getParam(motion, "ADBE Motion Scale", "Scale", 1),
            opacity: getParam(opacityComp, "ADBE Opacity", "Opacity", 0)
        };
    }

    function seqToMediaTime(clip, seqSec) {
        return makeTime(clip.inPoint.seconds + (seqSec - clip.start.seconds));
    }

    function mediaToSeqSec(clip, mediaTimeObj) {
        return clip.start.seconds + (mediaTimeObj.seconds - clip.inPoint.seconds);
    }

    function setKeyAtSeq(prop, clip, seqSec, val, bezier) {
        if (!prop) return;
        if (!prop.isTimeVarying()) prop.setTimeVarying(true);
        var mt = seqToMediaTime(clip, seqSec);
        prop.addKey(mt);
        prop.setValueAtKey(mt, val, true);
        if (bezier) {
            try { prop.setInterpolationTypeAtKey(mt, INTERP_BEZIER, true); } catch (e) {}
        }
    }

    function getRestingScale(clip) {
        var props = getMotionProps(clip);
        if (!props.scale) return 100;
        if (!props.scale.isTimeVarying()) {
            var v = props.scale.getValue();
            return (typeof v === "number") ? v : 100;
        }
        var keys = props.scale.getKeys();
        if (!keys || keys.length === 0) {
            var v2 = props.scale.getValue();
            return (typeof v2 === "number") ? v2 : 100;
        }
        var best = props.scale.getValueAtKey(keys[0]);
        for (var i = 1; i < keys.length; i++) {
            var kv = props.scale.getValueAtKey(keys[i]);
            if (kv > best) best = kv;
        }
        return best;
    }

    function getClipPosAtSeq(clip, seqSec) {
        var props = getMotionProps(clip);
        if (!props.pos) return [0.5, 0.5];
        try {
            if (props.pos.isTimeVarying()) {
                return props.pos.getValueAtTime(seqToMediaTime(clip, seqSec), 0);
            }
            return props.pos.getValue();
        } catch (e) {
            return [0.5, 0.5];
        }
    }

    function deselectAllVideoClips(seq) {
        for (var t = 0; t < seq.videoTracks.numTracks; t++) {
            var tr = seq.videoTracks[t];
            for (var c = 0; c < tr.clips.numItems; c++) {
                try { tr.clips[c].setSelected(false, true); } catch (e) {}
            }
        }
    }

    function getSelectedVideoClips(seq) {
        var list = [];
        for (var t = 0; t < seq.videoTracks.numTracks; t++) {
            var tr = seq.videoTracks[t];
            for (var c = 0; c < tr.clips.numItems; c++) {
                var cl = tr.clips[c];
                if (cl && cl.isSelected()) {
                    list.push({ clip: cl, trackIdx: t });
                }
            }
        }
        return list;
    }

    function isKeybindDarkClip(clip) {
        return clip && String(clip.name || "").indexOf("_Dark") !== -1;
    }

    function isKeybindLightClip(clip) {
        var n = String((clip && clip.name) || "");
        return n.indexOf("Keybind_") === 0 && n.indexOf("_Dark") === -1;
    }

    function isMouseBaseClip(clip) {
        var n = String((clip && clip.name) || "");
        return (
            n.indexOf("pm_base") !== -1 ||
            n.indexOf("pm_wheel_mouse") !== -1 ||
            n.indexOf("pm_scroll_mouse") !== -1 ||
            n.indexOf("Left Click - Mouse") !== -1 ||
            n.indexOf("Right Click - Mouse") !== -1 ||
            n.indexOf("Wheel Click - Mouse") !== -1 ||
            n.indexOf("Scroll - Mouse") !== -1
        );
    }

    function findMatchingBaseClipBelow(seq, trackIdx, overlayClip) {
        var tMid = (overlayClip.start.seconds + overlayClip.end.seconds) / 2.0;
        for (var t = trackIdx - 1; t >= 0; t--) {
            var tr = seq.videoTracks[t];
            for (var c = 0; c < tr.clips.numItems; c++) {
                var cl = tr.clips[c];
                if (!cl) continue;
                if (cl.start.seconds <= tMid + 0.05 && cl.end.seconds >= tMid - 0.05) {
                    if (isKeybindLightClip(cl) || isMouseBaseClip(cl)) {
                        return { clip: cl, trackIdx: t };
                    }
                }
            }
        }
        return null;
    }

    function findOverlayClipAbove(seq, baseTrackIdx, startSec) {
        var best = null;
        var bestDist = 9999;
        for (var t = baseTrackIdx + 1; t < seq.videoTracks.numTracks; t++) {
            var tr = seq.videoTracks[t];
            for (var c = 0; c < tr.clips.numItems; c++) {
                var cl = tr.clips[c];
                if (!cl) continue;
                var n = String(cl.name || "");
                if (n.indexOf("_Dark") !== -1 || n.indexOf("pressed") !== -1 || n.indexOf("Pressed") !== -1) {
                    var d = Math.abs(cl.start.seconds - startSec);
                    if (d < bestDist && d < 0.25) {
                        bestDist = d;
                        best = { clip: cl, trackIdx: t };
                    }
                }
            }
        }
        return best;
    }

    function clearKeysInRange(prop, clip, startSeq, endSeq) {
        if (!prop || !prop.isTimeVarying()) return;
        var keys = prop.getKeys();
        if (!keys) return;
        for (var i = keys.length - 1; i >= 0; i--) {
            var s = mediaToSeqSec(clip, keys[i]);
            if (s >= startSeq - 0.005 && s <= endSeq + 0.005) {
                try { prop.removeKey(keys[i]); } catch (e) {}
            }
        }
    }

    function applyKeyPressToClip(seq, lightClip, lightTrackIdx, tSec, pressDur, depthFactor, addSfx) {
        var baseScale = getRestingScale(lightClip);
        var pressedScale = baseScale * depthFactor;
        var pos = getClipPosAtSeq(lightClip, tSec);

        // Extend lightClip if playhead press goes past its end
        if (lightClip.end.seconds < tSec + pressDur * 2 + 0.05) {
            try { lightClip.end = makeTime(tSec + pressDur * 2 + 1.0); } catch (eEnd) {}
        }

        // Apply 3 Scale keyframes to Light clip
        var lProps = getMotionProps(lightClip);
        if (lProps.scale) {
            clearKeysInRange(lProps.scale, lightClip, tSec, tSec + pressDur * 2);
            setKeyAtSeq(lProps.scale, lightClip, tSec, baseScale, true);
            setKeyAtSeq(lProps.scale, lightClip, tSec + pressDur, pressedScale, true);
            setKeyAtSeq(lProps.scale, lightClip, tSec + pressDur * 2, baseScale, true);
        }

        // Locate matching Dark ProjectItem in _KeybindStudio / Keys
        var lightName = String(lightClip.name || "");
        var darkFileName = lightName.replace(/\.png$/i, "") + "_Dark.png";
        var keysBin = getStudioBin(KEYS_BIN_NAME);
        var darkProjItem = findItemInBinByName(keysBin, darkFileName);

        if (!darkProjItem) {
            // Try loading from disk next to light clip media path
            try {
                var lPath = lightClip.projectItem.getMediaPath();
                if (lPath) {
                    var dFile = new File(cleanPath(lPath).replace(/\.png$/i, "_Dark.png"));
                    if (dFile.exists) {
                        darkProjItem = importOrReuseInBin(dFile, keysBin);
                    }
                }
            } catch (eDisk) {}
        }

        if (darkProjItem) {
            var freeDark = findFreeVideoTrack(seq, tSec, tSec + pressDur, lightTrackIdx + 1);
            var darkClip = placeClipOnTrack(freeDark.track, darkProjItem, tSec, pressDur);
            if (darkClip) {
                var dProps = getMotionProps(darkClip);
                if (dProps.pos) dProps.pos.setValue(pos, true);
                if (dProps.scale) {
                    setKeyAtSeq(dProps.scale, darkClip, tSec, baseScale, true);
                    setKeyAtSeq(dProps.scale, darkClip, tSec + pressDur, pressedScale, true);
                }
            }
        }

        if (addSfx) addSfxAtTime(seq, tSec);
        return true;
    }

    function detectMousePresetFromClip(clip) {
        var n = String((clip && clip.name) || "");
        if (n.indexOf("Right Click") !== -1) return "right";
        if (n.indexOf("Wheel Click") !== -1 || n.indexOf("pm_wheel") !== -1) return "wheel";
        if (n.indexOf("Scroll") !== -1 || n.indexOf("pm_scroll") !== -1) return "scroll";
        return "left";
    }

    function triggerMouseAnimOnClip(seq, mouseClip, mouseTrackIdx, preset, tSec, addSfx) {
        var f = 1.0 / 60.0;
        var baseScale = getRestingScale(mouseClip);
        var pos = getClipPosAtSeq(mouseClip, tSec);
        var seqH = seq.frameSizeVertical || 1080;

        if (preset === "left" || preset === "right") {
            var pressedScale = baseScale * 0.70;
            if (mouseClip.end.seconds < tSec + 21 * f + 0.05) {
                try { mouseClip.end = makeTime(tSec + 21 * f + 1.0); } catch (eM) {}
            }
            var mProps = getMotionProps(mouseClip);
            if (mProps.scale) {
                clearKeysInRange(mProps.scale, mouseClip, tSec, tSec + 21 * f);
                setKeyAtSeq(mProps.scale, mouseClip, tSec, baseScale, true);
                setKeyAtSeq(mProps.scale, mouseClip, tSec + 10 * f, pressedScale, true);
                setKeyAtSeq(mProps.scale, mouseClip, tSec + 21 * f, baseScale, true);
            }

            // Pressed overlay on track above
            var prItem = ensureMouseProjectItem(preset === "left" ? "left_pressed" : "right_pressed");
            var freePr = findFreeVideoTrack(seq, tSec, tSec + 10 * f, mouseTrackIdx + 1);
            var prClip = placeClipOnTrack(freePr.track, prItem, tSec, 10 * f);
            if (prClip) {
                prClip.name = (preset === "left") ? "Left Click - Pressed" : "Right Click - Pressed";
                var prProps = getMotionProps(prClip);
                if (prProps.pos) prProps.pos.setValue(pos, true);
                if (prProps.scale) {
                    setKeyAtSeq(prProps.scale, prClip, tSec, baseScale, true);
                    setKeyAtSeq(prProps.scale, prClip, tSec + 10 * f, pressedScale, true);
                }
            }

            // Click FX burst on track above Pressed
            var fxItem = ensureMouseProjectItem(preset === "left" ? "left_fx" : "right_fx");
            var freeFx = findFreeVideoTrack(seq, tSec, tSec + 11 * f, freePr.index + 1);
            var fxClip = placeClipOnTrack(freeFx.track, fxItem, tSec, 11 * f);
            if (fxClip) {
                fxClip.name = (preset === "left") ? "Left Click - Click FX" : "Right Click - Click FX";
                var fxProps = getMotionProps(fxClip);
                if (fxProps.pos) fxProps.pos.setValue(pos, true);
                if (fxProps.scale) {
                    setKeyAtSeq(fxProps.scale, fxClip, tSec, baseScale * 0.72, false);
                    setKeyAtSeq(fxProps.scale, fxClip, tSec + 10 * f, baseScale * 1.02, false);
                }
                if (fxProps.opacity) {
                    setKeyAtSeq(fxProps.opacity, fxClip, tSec, 100, false);
                    setKeyAtSeq(fxProps.opacity, fxClip, tSec + 10 * f, 0, false);
                }
            }
        } else if (preset === "wheel") {
            var wFxItem = ensureMouseProjectItem("wheel_fx");
            var freeWFx = findFreeVideoTrack(seq, tSec, tSec + 10 * f, mouseTrackIdx + 1);
            var wFxClip = placeClipOnTrack(freeWFx.track, wFxItem, tSec, 10 * f);
            if (wFxClip) {
                wFxClip.name = "Wheel Click - Click FX";
                var wProps = getMotionProps(wFxClip);
                if (wProps.pos) wProps.pos.setValue(pos, true);
                if (wProps.scale) {
                    setKeyAtSeq(wProps.scale, wFxClip, tSec, baseScale * 0.95, false);
                    setKeyAtSeq(wProps.scale, wFxClip, tSec + 9 * f, baseScale * 1.45, false);
                }
                if (wProps.opacity) {
                    setKeyAtSeq(wProps.opacity, wFxClip, tSec, 100, false);
                    setKeyAtSeq(wProps.opacity, wFxClip, tSec + 9 * f, 0, false);
                }
            }
        } else if (preset === "scroll" || preset === "scroll_up" || preset === "scroll_down") {
            var slideDeltaY = (132.0 * (baseScale / 100.0)) / seqH;
            if (preset === "scroll" || preset === "scroll_up") {
                var upItem = ensureMouseProjectItem("scroll_up");
                var freeUp = findFreeVideoTrack(seq, tSec, tSec + 24 * f, mouseTrackIdx + 1);
                var upClip = placeClipOnTrack(freeUp.track, upItem, tSec, 24 * f);
                if (upClip) {
                    upClip.name = "Scroll - Arrows Up";
                    var uProps = getMotionProps(upClip);
                    if (uProps.scale) uProps.scale.setValue(baseScale, true);
                    if (uProps.pos) {
                        setKeyAtSeq(uProps.pos, upClip, tSec, [pos[0], pos[1]], false);
                        setKeyAtSeq(uProps.pos, upClip, tSec + 24 * f, [pos[0], pos[1] - slideDeltaY], false);
                    }
                    if (uProps.opacity) {
                        setKeyAtSeq(uProps.opacity, upClip, tSec, 100, false);
                        setKeyAtSeq(uProps.opacity, upClip, tSec + 24 * f, 0, false);
                    }
                }
            }
            if (preset === "scroll" || preset === "scroll_down") {
                var dnStart = (preset === "scroll") ? (tSec + 37 * f) : tSec;
                var dnItem = ensureMouseProjectItem("scroll_down");
                var freeDn = findFreeVideoTrack(seq, dnStart, dnStart + 24 * f, mouseTrackIdx + 1);
                var dnClip = placeClipOnTrack(freeDn.track, dnItem, dnStart, 24 * f);
                if (dnClip) {
                    dnClip.name = "Scroll - Arrows Down";
                    var dProps = getMotionProps(dnClip);
                    if (dProps.scale) dProps.scale.setValue(baseScale, true);
                    if (dProps.pos) {
                        setKeyAtSeq(dProps.pos, dnClip, dnStart, [pos[0], pos[1]], false);
                        setKeyAtSeq(dProps.pos, dnClip, dnStart + 24 * f, [pos[0], pos[1] + slideDeltaY], false);
                    }
                    if (dProps.opacity) {
                        setKeyAtSeq(dProps.opacity, dnClip, dnStart, 100, false);
                        setKeyAtSeq(dProps.opacity, dnClip, dnStart + 24 * f, 0, false);
                    }
                }
            }
        }

        if (addSfx) addSfxAtTime(seq, tSec);
        return true;
    }

    // -------------------------------------------------------------------------
    // PUBLIC API (Matches AE KMS API 1:1!)
    // -------------------------------------------------------------------------
    function insertKeybindFromFiles(displayText, keyType, lightPath, darkPath, keyWidthPx, insertScale, autoPress, layoutMode, pressFrames, depthPct, addSfx) {
        var seq = getActiveSeq();
        if (!seq) return fail("Open or select a sequence in Premiere Pro first.");

        try {
            var scaleVal = (typeof insertScale === "number" && insertScale > 5) ? insertScale : 100;
            var pressDur = ((typeof pressFrames === "number" && pressFrames > 0) ? pressFrames : 10) / 60.0;
            var depthFactor = ((typeof depthPct === "number" && depthPct > 10) ? depthPct : 75) / 100.0;
            var tSec = seq.getPlayerPosition().seconds;
            var seqW = seq.frameSizeHorizontal || 1920;

            // Check previous selected keybind for side-by-side placement
            var targetPos = [0.5, 0.5];
            var prevSel = getSelectedVideoClips(seq);
            if (layoutMode === "row" && prevSel.length > 0) {
                var ref = prevSel[0];
                if (isKeybindDarkClip(ref.clip)) {
                    var below = findMatchingBaseClipBelow(seq, ref.trackIdx, ref.clip);
                    if (below) ref = below;
                }
                if (isKeybindLightClip(ref.clip)) {
                    var refPos = getClipPosAtSeq(ref.clip, tSec);
                    var refScale = getRestingScale(ref.clip);
                    var refName = String(ref.clip.name || "").toLowerCase();
                    var refW = 200;
                    if (refName.indexOf("space") !== -1) refW = 875;
                    else if (refName.length > 13) refW = 275;
                    var newW = (keyWidthPx && keyWidthPx > 100) ? (keyWidthPx - 60) : 200;
                    var gap = 28;
                    var dxNorm = (((refW / 2) + (newW / 2) + gap) * (refScale / 100.0)) / seqW;
                    targetPos = [refPos[0] + dxNorm, refPos[1]];
                    scaleVal = refScale;
                }
            }

            var keysBin = getStudioBin(KEYS_BIN_NAME);
            var lightItem = importOrReuseInBin(new File(lightPath), keysBin);
            // Pre-import dark item into bin so Press is instantaneous
            importOrReuseInBin(new File(darkPath), keysBin);

            var freeV = findFreeVideoTrack(seq, tSec, tSec + DEFAULT_CLIP_DUR, 0);
            var lightClip = placeClipOnTrack(freeV.track, lightItem, tSec, DEFAULT_CLIP_DUR);
            if (!lightClip) return fail("Could not place clip on video track.");

            var mProps = getMotionProps(lightClip);
            if (mProps.pos) mProps.pos.setValue(targetPos, true);
            if (mProps.scale) mProps.scale.setValue(scaleVal, true);

            if (autoPress) {
                applyKeyPressToClip(seq, lightClip, freeV.index, tSec, pressDur, depthFactor, addSfx);
            }

            deselectAllVideoClips(seq);
            try { lightClip.setSelected(true, true); } catch (eSel) {}

            return ok({
                key: displayText,
                keyType: keyType,
                layerName: lightClip.name,
                time: tSec
            });
        } catch (err) {
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    function triggerPressSelected(pressFrames, depthPct, addSfx) {
        var seq = getActiveSeq();
        if (!seq) return fail("No active sequence in Premiere Pro.");

        var sel = getSelectedVideoClips(seq);
        if (sel.length === 0) {
            return fail("Select at least one Keybind (or Mouse) clip on the timeline.");
        }

        try {
            var pressDur = ((typeof pressFrames === "number" && pressFrames > 0) ? pressFrames : 10) / 60.0;
            var depthFactor = ((typeof depthPct === "number" && depthPct > 10) ? depthPct : 75) / 100.0;
            var tSec = seq.getPlayerPosition().seconds;

            var targets = [];
            for (var i = 0; i < sel.length; i++) {
                var entry = sel[i];
                if (isKeybindDarkClip(entry.clip) || String(entry.clip.name || "").indexOf("Pressed") !== -1) {
                    var below = findMatchingBaseClipBelow(seq, entry.trackIdx, entry.clip);
                    if (below) entry = below;
                }
                var dup = false;
                for (var j = 0; j < targets.length; j++) {
                    if (targets[j].clip === entry.clip) { dup = true; break; }
                }
                if (!dup) targets.push(entry);
            }

            var count = 0;
            for (var m = 0; m < targets.length; m++) {
                var tItem = targets[m];
                if (isMouseBaseClip(tItem.clip)) {
                    triggerMouseAnimOnClip(seq, tItem.clip, tItem.trackIdx, detectMousePresetFromClip(tItem.clip), tSec, (m === 0) ? addSfx : false);
                    count++;
                } else {
                    applyKeyPressToClip(seq, tItem.clip, tItem.trackIdx, tSec, pressDur, depthFactor, (m === 0) ? addSfx : false);
                    count++;
                }
            }

            deselectAllVideoClips(seq);
            for (var r = 0; r < targets.length; r++) {
                try { targets[r].clip.setSelected(true, true); } catch (eS) {}
            }

            return ok({ count: count, time: tSec });
        } catch (err) {
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    function extendHoldSelected(pressFrames) {
        var seq = getActiveSeq();
        if (!seq) return fail("No active sequence in Premiere Pro.");

        var sel = getSelectedVideoClips(seq);
        if (sel.length === 0) {
            return fail("Select a Keybind (or Mouse) clip to extend its hold duration.");
        }

        try {
            var defaultDur = ((typeof pressFrames === "number" && pressFrames > 0) ? pressFrames : 10) / 60.0;
            var tTarget = seq.getPlayerPosition().seconds;
            var eps = 0.015;

            var targets = [];
            for (var i = 0; i < sel.length; i++) {
                var entry = sel[i];
                if (isKeybindDarkClip(entry.clip) || String(entry.clip.name || "").indexOf("Pressed") !== -1) {
                    var below = findMatchingBaseClipBelow(seq, entry.trackIdx, entry.clip);
                    if (below) entry = below;
                }
                var dup = false;
                for (var j = 0; j < targets.length; j++) {
                    if (targets[j].clip === entry.clip) { dup = true; break; }
                }
                if (!dup) targets.push(entry);
            }

            var extended = 0;
            var lastReason = "";

            for (var m = 0; m < targets.length; m++) {
                var cl = targets[m].clip;
                var trIdx = targets[m].trackIdx;
                var props = getMotionProps(cl);
                if (!props.scale || !props.scale.isTimeVarying()) {
                    lastReason = "Clip '" + cl.name + "' has no press animation yet. Click 'Press' first.";
                    continue;
                }

                var rawKeys = props.scale.getKeys();
                if (!rawKeys || rawKeys.length < 3) {
                    lastReason = "Clip '" + cl.name + "' has no press animation yet. Click 'Press' first.";
                    continue;
                }

                var keys = [];
                for (var k = 0; k < rawKeys.length; k++) {
                    keys.push({
                        mt: rawKeys[k],
                        t: mediaToSeqSec(cl, rawKeys[k]),
                        v: props.scale.getValueAtKey(rawKeys[k])
                    });
                }

                // Group press clusters (3-key tap or 4-key hold)
                var clusters = [];
                var p = 0;
                while (p <= keys.length - 3) {
                    var kA = keys[p];
                    var kB = keys[p + 1];
                    var kC = keys[p + 2];
                    if (kB.v < kA.v * 0.95) {
                        var isHold4 = (p + 3 < keys.length) &&
                            (Math.abs(kC.v - kB.v) < 0.5) &&
                            (keys[p + 3].v > kB.v * 1.05);
                        if (isHold4) {
                            clusters.push({ kStart: kA, kDown: kB, kHold: kC, kEnd: keys[p + 3], is4: true });
                            p += 4;
                            continue;
                        }
                        if (kC.v > kB.v * 1.05) {
                            clusters.push({ kStart: kA, kDown: kB, kHold: null, kEnd: kC, is4: false });
                            p += 3;
                            continue;
                        }
                    }
                    p++;
                }

                if (clusters.length === 0) {
                    lastReason = "No press cycle found on '" + cl.name + "'.";
                    continue;
                }

                var chosen = null;
                for (var c = clusters.length - 1; c >= 0; c--) {
                    if (clusters[c].kStart.t < tTarget - eps) {
                        chosen = clusters[c];
                        break;
                    }
                }
                if (!chosen) {
                    lastReason = "Move the playhead AFTER the start of the press animation to extend.";
                    continue;
                }
                if (tTarget < chosen.kDown.t - eps) {
                    lastReason = "Move the playhead past the pressed-down keyframe to extend.";
                    continue;
                }

                var baseVal = chosen.kStart.v;
                var pressedVal = chosen.kDown.v;
                var releaseDur = chosen.is4 ? (chosen.kEnd.t - chosen.kHold.t) : (chosen.kEnd.t - chosen.kDown.t);
                if (releaseDur < 0.02) releaseDur = defaultDur;

                // Remove old kEnd (and kHold if 4-key)
                try { props.scale.removeKey(chosen.kEnd.mt); } catch (eR1) {}
                if (chosen.is4) {
                    try { props.scale.removeKey(chosen.kHold.mt); } catch (eR2) {}
                }

                var needHold = (tTarget > chosen.kDown.t + eps);
                var newEndSec = needHold ? (tTarget + releaseDur) : (chosen.kDown.t + releaseDur);

                if (cl.end.seconds < newEndSec + 0.05) {
                    try { cl.end = makeTime(newEndSec + 0.5); } catch (eExt) {}
                }

                if (needHold) {
                    setKeyAtSeq(props.scale, cl, tTarget, pressedVal, true);
                    setKeyAtSeq(props.scale, cl, newEndSec, baseVal, true);
                } else {
                    setKeyAtSeq(props.scale, cl, newEndSec, baseVal, true);
                }

                // Extend matching Dark / Pressed overlay clip on track above!
                var overlay = findOverlayClipAbove(seq, trIdx, chosen.kStart.t);
                if (overlay && overlay.clip) {
                    var finalDarkEnd = needHold ? tTarget : chosen.kDown.t;
                    try { overlay.clip.end = makeTime(finalDarkEnd); } catch (eOv) {}
                    var ovProps = getMotionProps(overlay.clip);
                    if (ovProps.scale && needHold) {
                        clearKeysInRange(ovProps.scale, overlay.clip, chosen.kDown.t + 0.01, finalDarkEnd + 10.0);
                        setKeyAtSeq(ovProps.scale, overlay.clip, finalDarkEnd, pressedVal, true);
                    }
                }

                extended++;
            }

            if (extended === 0) return fail(lastReason || "Could not extend current selection.");
            return ok({ count: extended, holdUntil: tTarget });
        } catch (err) {
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    function clearPressAnimation() {
        var seq = getActiveSeq();
        if (!seq) return fail("No active sequence.");
        var sel = getSelectedVideoClips(seq);
        if (sel.length === 0) return fail("Select a key clip first.");

        try {
            var count = 0;
            for (var i = 0; i < sel.length; i++) {
                var cl = sel[i].clip;
                var props = getMotionProps(cl);
                var rest = getRestingScale(cl);
                if (props.scale && props.scale.isTimeVarying()) {
                    props.scale.setTimeVarying(false);
                    props.scale.setValue(rest, true);
                }
                count++;
            }
            return ok({ count: count });
        } catch (err) {
            return fail(err.toString());
        }
    }

    function importMousePreset(presetType, mouseScale, addSfx) {
        var seq = getActiveSeq();
        if (!seq) return fail("Open or select a sequence in Premiere Pro first.");

        try {
            var tSec = seq.getPlayerPosition().seconds;
            var scaleVal = (typeof mouseScale === "number" && mouseScale > 5) ? mouseScale : 45;
            var baseKey = "base";
            var baseName = "Left Click - Mouse";
            if (presetType === "right") { baseKey = "base"; baseName = "Right Click - Mouse"; }
            else if (presetType === "wheel") { baseKey = "wheel_mouse"; baseName = "Wheel Click - Mouse"; }
            else if (presetType === "scroll" || presetType === "scroll_up" || presetType === "scroll_down") {
                baseKey = "scroll_mouse";
                baseName = "Scroll - Mouse";
            }

            var baseItem = ensureMouseProjectItem(baseKey);
            var freeBase = findFreeVideoTrack(seq, tSec, tSec + DEFAULT_CLIP_DUR, 0);
            var mouseClip = placeClipOnTrack(freeBase.track, baseItem, tSec, DEFAULT_CLIP_DUR);
            if (!mouseClip) return fail("Could not place mouse clip on timeline.");
            mouseClip.name = baseName;

            var mProps = getMotionProps(mouseClip);
            if (mProps.pos) mProps.pos.setValue([0.5, 0.5], true);
            if (mProps.scale) mProps.scale.setValue(scaleVal, true);

            triggerMouseAnimOnClip(seq, mouseClip, freeBase.index, presetType, tSec, addSfx);

            deselectAllVideoClips(seq);
            try { mouseClip.setSelected(true, true); } catch (eS) {}

            return ok({ preset: presetType, layerName: baseName, time: tSec });
        } catch (err) {
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    function syncAssetsToProject() {
        var projAssets = getProjectAssetsFolder();
        if (!projAssets) {
            return fail("Save your Premiere Pro project (.prproj) first so the plugin can create the 'assets' folder next to it.");
        }

        try {
            var studioBin = findChildBin(app.project.rootItem, ROOT_BIN_NAME);
            if (!studioBin) {
                return ok({ assetsPath: cleanPath(projAssets.fsName), syncedFiles: 0, healedComps: 0 });
            }

            var synced = 0;
            function walkBin(bin) {
                if (!bin || !bin.children) return;
                for (var i = 0; i < bin.children.numItems; i++) {
                    var item = bin.children[i];
                    if (!item) continue;
                    if (item.type === ProjectItemType.BIN) {
                        walkBin(item);
                    } else {
                        try {
                            var curPath = item.getMediaPath();
                            if (curPath) {
                                var srcF = new File(curPath);
                                if (!srcF.exists) {
                                    // Try plugin assets fallback
                                    var alt1 = new File(getExtAssetsDir() + "/ppro/" + item.name);
                                    var alt2 = new File(getExtAssetsDir() + "/" + item.name);
                                    if (alt1.exists) srcF = alt1;
                                    else if (alt2.exists) srcF = alt2;
                                }
                                if (srcF.exists) {
                                    var localCopy = mirrorToProjectAssets(srcF);
                                    if (!samePath(curPath, localCopy.fsName) || item.isOffline()) {
                                        item.changeMediaPath(localCopy.fsName, true);
                                        synced++;
                                    }
                                }
                            }
                        } catch (eWalk) {}
                    }
                }
            }
            walkBin(studioBin);

            return ok({
                assetsPath: cleanPath(projAssets.fsName),
                syncedFiles: synced,
                healedComps: 0
            });
        } catch (err) {
            return fail(err.toString() + " (line " + err.line + ")");
        }
    }

    return {
        setExtensionPath: setExtensionPath,
        getTargetAssetsDir: getTargetAssetsDir,
        insertKeybindFromFiles: insertKeybindFromFiles,
        triggerPressSelected: triggerPressSelected,
        extendHoldSelected: extendHoldSelected,
        clearPressAnimation: clearPressAnimation,
        importMousePreset: importMousePreset,
        syncAssetsToProject: syncAssetsToProject
    };
})();
