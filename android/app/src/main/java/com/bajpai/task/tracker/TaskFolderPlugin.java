package com.bajpai.task.tracker;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Text files inside a folder the user picked (Storage Access Framework).
 * Paths are relative ("feeds/study.csv"); folders are created as needed.
 * JS side: src/native/folderStore.js. Test double: src/native/testing/fakeTaskFolder.js.
 */
@CapacitorPlugin(name = "TaskFolder")
public class TaskFolderPlugin extends Plugin {

    // octet-stream stops the provider from appending ".txt" to names like "x.md".
    private static final String OCTET = "application/octet-stream";
    private static final String TMP_SUFFIX = ".tt-tmp";

    private static final class Entry {
        final Uri uri;
        final String name;
        final boolean dir;
        Entry(Uri uri, String name, boolean dir) { this.uri = uri; this.name = name; this.dir = dir; }
    }

    private static final class CodedException extends Exception {
        final String code;
        CodedException(String code, String message) { super(message); this.code = code; }
    }

    private ContentResolver resolver() { return getContext().getContentResolver(); }

    // ---------------------------------------------------------------- paths

    private static String[] segments(String path, boolean allowRoot) throws CodedException {
        if (path == null) throw new CodedException("BAD_PATH", "Missing path");
        if (path.isEmpty()) {
            if (allowRoot) return new String[0];
            throw new CodedException("BAD_PATH", "Empty path");
        }
        if (path.startsWith("/") || path.contains("\\")) throw new CodedException("BAD_PATH", "Invalid path: " + path);
        String[] segs = path.split("/", -1);
        for (String s : segs) {
            if (s.isEmpty() || s.equals(".") || s.equals("..")) throw new CodedException("BAD_PATH", "Invalid path: " + path);
        }
        return segs;
    }

    private static Entry root(Uri tree) {
        return new Entry(DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)), "", true);
    }

    private Entry child(Uri tree, Entry parent, String name) {
        for (Entry e : children(tree, parent)) if (e.name.equals(name)) return e;
        return null;
    }

    private java.util.List<Entry> children(Uri tree, Entry parent) {
        java.util.List<Entry> out = new java.util.ArrayList<>();
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getDocumentId(parent.uri));
        String[] projection = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE };
        try (Cursor c = resolver().query(childrenUri, projection, null, null, null)) {
            while (c != null && c.moveToNext()) {
                out.add(new Entry(
                    DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)),
                    c.getString(1),
                    Document.MIME_TYPE_DIR.equals(c.getString(2))));
            }
        }
        return out;
    }

    /** Walks segs[0..count) as folders; creates missing ones if create, else returns null. */
    private Entry folder(Uri tree, String[] segs, int count, boolean create) throws Exception {
        Entry cur = root(tree);
        for (int i = 0; i < count; i++) {
            Entry next = child(tree, cur, segs[i]);
            if (next == null) {
                if (!create) return null;
                Uri made = DocumentsContract.createDocument(resolver(), cur.uri, Document.MIME_TYPE_DIR, segs[i]);
                if (made == null) throw new CodedException("IO_ERROR", "Could not create folder " + segs[i]);
                next = new Entry(made, segs[i], true);
            } else if (!next.dir) {
                throw new CodedException("IO_ERROR", segs[i] + " is a file, not a folder");
            }
            cur = next;
        }
        return cur;
    }

    private Entry find(Uri tree, String[] segs) throws Exception {
        Entry parent = folder(tree, segs, segs.length - 1, false);
        return parent == null ? null : child(tree, parent, segs[segs.length - 1]);
    }

    private String read(Uri uri) throws Exception {
        try (InputStream in = resolver().openInputStream(uri); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            if (in == null) throw new CodedException("IO_ERROR", "Cannot open file");
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    // ---------------------------------------------------------------- calls

    private interface Work { JSObject run(Uri tree) throws Exception; }

    private void runInBackground(PluginCall call, Work work) {
        String uriStr = call.getString("uri");
        if (uriStr == null || uriStr.isEmpty()) {
            call.reject("No folder chosen", "BAD_ARGS");
            return;
        }
        getBridge().execute(() -> {
            try {
                call.resolve(work.run(Uri.parse(uriStr)));
            } catch (CodedException e) {
                call.reject(e.getMessage(), e.code);
            } catch (Throwable t) {
                call.reject(String.valueOf(t.getMessage()), "IO_ERROR", new Exception(t));
            }
        });
    }

    @PluginMethod
    public void readText(PluginCall call) {
        runInBackground(call, tree -> {
            String[] segs = segments(call.getString("path"), false);
            Entry parent = folder(tree, segs, segs.length - 1, false);
            JSObject ret = new JSObject();
            if (parent == null) { ret.put("exists", false); return ret; }
            String name = segs[segs.length - 1];
            Entry file = child(tree, parent, name);
            if (file == null) {
                // A write that finished the temp file but not the swap: recover it.
                Entry tmp = child(tree, parent, name + TMP_SUFFIX);
                if (tmp != null) {
                    Uri renamed = DocumentsContract.renameDocument(resolver(), tmp.uri, name);
                    file = new Entry(renamed != null ? renamed : tmp.uri, name, false);
                }
            }
            if (file == null || file.dir) { ret.put("exists", false); return ret; }
            ret.put("exists", true);
            ret.put("text", read(file.uri));
            return ret;
        });
    }

    @PluginMethod
    public void writeText(PluginCall call) {
        runInBackground(call, tree -> {
            String[] segs = segments(call.getString("path"), false);
            String text = call.getString("text", "");
            String name = segs[segs.length - 1];
            Entry parent = folder(tree, segs, segs.length - 1, true);

            Entry oldTmp = child(tree, parent, name + TMP_SUFFIX);
            if (oldTmp != null) DocumentsContract.deleteDocument(resolver(), oldTmp.uri);
            Uri tmp = DocumentsContract.createDocument(resolver(), parent.uri, OCTET, name + TMP_SUFFIX);
            if (tmp == null) throw new CodedException("IO_ERROR", "Could not create " + name);
            try (OutputStream out = resolver().openOutputStream(tmp, "wt")) {
                if (out == null) throw new CodedException("IO_ERROR", "Cannot write " + name);
                out.write(text.getBytes(StandardCharsets.UTF_8));
            }
            // Swap: the full new content exists before the old file goes away.
            Entry existing = child(tree, parent, name);
            if (existing != null) {
                if (existing.dir) throw new CodedException("IO_ERROR", name + " is a folder");
                DocumentsContract.deleteDocument(resolver(), existing.uri);
            }
            if (DocumentsContract.renameDocument(resolver(), tmp, name) == null) {
                throw new CodedException("IO_ERROR", "Could not rename temp file for " + name);
            }
            return new JSObject();
        });
    }

    @PluginMethod
    public void list(PluginCall call) {
        runInBackground(call, tree -> {
            String[] segs = segments(call.getString("path"), true);
            Entry dir = folder(tree, segs, segs.length, false);
            JSArray entries = new JSArray();
            if (dir != null) {
                for (Entry e : children(tree, dir)) {
                    if (e.name.endsWith(TMP_SUFFIX)) continue;
                    JSObject o = new JSObject();
                    o.put("name", e.name);
                    o.put("isDir", e.dir);
                    entries.put(o);
                }
            }
            JSObject ret = new JSObject();
            ret.put("entries", entries);
            return ret;
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        runInBackground(call, tree -> {
            String[] segs = segments(call.getString("path"), false);
            Entry target = find(tree, segs);
            if (target == null) return new JSObject();
            if (target.dir && !children(tree, target).isEmpty()) {
                throw new CodedException("NOT_EMPTY", "Folder not empty: " + call.getString("path"));
            }
            DocumentsContract.deleteDocument(resolver(), target.uri);
            return new JSObject();
        });
    }

    @PluginMethod
    public void rename(PluginCall call) {
        runInBackground(call, tree -> {
            String[] from = segments(call.getString("from"), false);
            String[] to = segments(call.getString("to"), false);
            Entry srcParent = folder(tree, from, from.length - 1, false);
            Entry src = srcParent == null ? null : child(tree, srcParent, from[from.length - 1]);
            if (src == null) throw new CodedException("NOT_FOUND", "Not found: " + call.getString("from"));

            Entry dstParent = folder(tree, to, to.length - 1, true);
            String toName = to[to.length - 1];
            if (child(tree, dstParent, toName) != null) {
                throw new CodedException("EXISTS", "Already exists: " + call.getString("to"));
            }
            Uri moved = src.uri;
            if (!DocumentsContract.getDocumentId(srcParent.uri).equals(DocumentsContract.getDocumentId(dstParent.uri))) {
                moved = DocumentsContract.moveDocument(resolver(), src.uri, srcParent.uri, dstParent.uri);
                if (moved == null) throw new CodedException("IO_ERROR", "Could not move " + src.name);
            }
            if (!src.name.equals(toName)) {
                if (DocumentsContract.renameDocument(resolver(), moved, toName) == null) {
                    throw new CodedException("IO_ERROR", "Could not rename to " + toName);
                }
            }
            return new JSObject();
        });
    }

    // ------------------------------------------- import a file, open apps

    private static final int MAX_IMPORT_BYTES = 2 * 1024 * 1024;

    @PluginMethod
    public void pickTextFile(PluginCall call) {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{ "text/*", "application/octet-stream" });
            startActivityForResult(call, intent, "pickTextFileCallback");
        } catch (Throwable t) {
            call.reject("Failed to open file picker: " + t.getMessage(), "PICK_ERROR");
        }
    }

    @ActivityCallback
    private void pickTextFileCallback(PluginCall call, ActivityResult result) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("File picker cancelled", "CANCELLED");
            return;
        }
        Uri uri = result.getData().getData();
        getBridge().execute(() -> {
            try {
                String name = null;
                long size = -1;
                try (Cursor c = resolver().query(uri, new String[]{ android.provider.OpenableColumns.DISPLAY_NAME, android.provider.OpenableColumns.SIZE }, null, null, null)) {
                    if (c != null && c.moveToFirst()) { name = c.getString(0); size = c.isNull(1) ? -1 : c.getLong(1); }
                }
                if (size > MAX_IMPORT_BYTES) throw new CodedException("TOO_BIG", "File is larger than 2 MB");
                String text = read(uri);
                if (text.length() > MAX_IMPORT_BYTES) throw new CodedException("TOO_BIG", "File is larger than 2 MB");
                JSObject ret = new JSObject();
                ret.put("name", name != null ? name : "Imported.md");
                ret.put("text", text);
                call.resolve(ret);
            } catch (CodedException e) {
                call.reject(e.getMessage(), e.code);
            } catch (Throwable t) {
                call.reject("Could not read file: " + t.getMessage(), "IO_ERROR");
            }
        });
    }

    /** Opens another installed app by package name (e.g. Samsung Notes). */
    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = call.getString("package");
        if (pkg == null || pkg.isEmpty()) { call.reject("Missing package", "BAD_ARGS"); return; }
        Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
        if (launch == null) { call.reject("App is not installed", "NOT_INSTALLED"); return; }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(launch);
        call.resolve();
    }

    // ------------------------------------------------- folder pick + check

    @PluginMethod
    public void pickFolder(PluginCall call) {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
            startActivityForResult(call, intent, "pickFolderCallback");
        } catch (Throwable t) {
            call.reject("Failed to start folder picker: " + t.getMessage(), "PICK_ERROR");
        }
    }

    @ActivityCallback
    private void pickFolderCallback(PluginCall call, ActivityResult result) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("Folder picker cancelled", "CANCELLED");
            return;
        }
        try {
            Uri tree = result.getData().getData();
            resolver().takePersistableUriPermission(tree,
                Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            String name = null;
            try (Cursor c = resolver().query(root(tree).uri, new String[]{ Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst()) name = c.getString(0);
            }
            JSObject ret = new JSObject();
            ret.put("uri", tree.toString());
            ret.put("name", name != null ? name : tree.getLastPathSegment());
            call.resolve(ret);
        } catch (Throwable t) {
            call.reject("Could not keep folder permission: " + t.getMessage(), "PERMISSION_ERROR");
        }
    }

    @PluginMethod
    public void checkFolder(PluginCall call) {
        runInBackground(call, tree -> {
            boolean canRead = false, canWrite = false;
            for (UriPermission p : resolver().getPersistedUriPermissions()) {
                if (p.getUri().equals(tree)) { canRead = p.isReadPermission(); canWrite = p.isWritePermission(); }
            }
            boolean reachable = false;
            if (canRead) {
                try (Cursor c = resolver().query(root(tree).uri, new String[]{ Document.COLUMN_DOCUMENT_ID }, null, null, null)) {
                    reachable = c != null && c.moveToFirst();
                } catch (Throwable ignored) { }
            }
            JSObject ret = new JSObject();
            ret.put("ok", reachable && canRead && canWrite);
            ret.put("canRead", canRead);
            ret.put("canWrite", canWrite);
            return ret;
        });
    }
}
