package br.com.gestao.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * Atualizacao do APK por dentro do app: baixa o arquivo com DownloadManager,
 * mostra o progresso para a tela e abre o instalador do Android com o
 * conteudo baixado (FileProvider + ACTION_VIEW). O usuario so confirma a
 * instalacao na janela do sistema; os dados locais sao preservados.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String APK_NAME = "gestao-update.apk";
    private static final String MIME_APK = "application/vnd.android.package-archive";
    private static final long POLL_MS = 300L;
    private static final long TIMEOUT_MS = 15L * 60L * 1000L;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private long downloadId = -1L;
    private boolean downloading = false;
    private Runnable pollTask;
    private PluginCall activeCall;

    private boolean canInstall() {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canInstall());
        call.resolve(ret);
    }

    @PluginMethod
    public void openInstallPermission(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(intent);
        } catch (Exception first) {
            try {
                Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.getPackageName()));
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(fallback);
            } catch (Exception second) {
                call.reject("Nao foi possivel abrir as configuracoes de instalacao.");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String url = call.getString("url");
        String version = call.getString("version");
        Long sizeValue = call.getLong("size");
        long size = sizeValue != null ? sizeValue : 0L;
        if (url == null || url.isEmpty()) {
            call.reject("Endereco do APK ausente.");
            return;
        }
        if (!canInstall()) {
            JSObject ret = new JSObject();
            ret.put("status", "permission");
            call.resolve(ret);
            return;
        }
        startDownload(call, url, version != null ? version : "", size);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        stopDownload(true);
        call.resolve();
    }

    private File apkFile() {
        File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir == null) return null;
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, APK_NAME);
    }

    private void startDownload(PluginCall call, String url, String version, long expectedSize) {
        Context context = getContext();
        DownloadManager manager = (DownloadManager) context.getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) {
            call.reject("Gerenciador de downloads indisponivel.");
            return;
        }
        File apk = apkFile();
        if (apk == null) {
            call.reject("Armazenamento indisponivel.");
            return;
        }
        if (downloading || activeCall != null) {
            stopDownload(false);
        }
        if (apk.exists()) apk.delete();
        try {
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setTitle("Gestao " + version);
            request.setDescription("Baixando a atualizacao do app");
            request.setMimeType(MIME_APK);
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE);
            request.setDestinationInExternalFilesDir(context, Environment.DIRECTORY_DOWNLOADS, APK_NAME);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(false);
            downloadId = manager.enqueue(request);
            activeCall = call;
            downloading = true;
            emitProgress(0L, 0L, expectedSize);
            startPolling(expectedSize);
        } catch (Exception error) {
            downloading = false;
            activeCall = null;
            call.reject("Nao foi possivel iniciar o download: " + error.getMessage());
        }
    }

    private void emitProgress(long downloaded, long total) {
        long effectiveTotal = total > 0 ? total : 0;
        int percent = effectiveTotal > 0 ? (int) Math.min(100L, Math.round(downloaded * 100.0 / effectiveTotal)) : 0;
        JSObject data = new JSObject();
        data.put("percent", percent);
        data.put("downloaded", downloaded);
        data.put("total", effectiveTotal);
        notifyListeners("progress", data);
    }

    private void startPolling(final long expectedSize) {
        stopPolling();
        final long startedAt = System.currentTimeMillis();
        pollTask = new Runnable() {
            @Override
            public void run() {
                if (!downloading || activeCall == null) return;
                DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
                if (manager == null) {
                    fail("Gerenciador de downloads indisponivel.");
                    return;
                }
                Cursor cursor = manager.query(new DownloadManager.Query().setFilterById(downloadId));
                long downloaded = 0L;
                long total = expectedSize;
                if (cursor != null) {
                    try {
                        if (cursor.moveToFirst()) {
                            int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                            downloaded = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                            long reportedTotal = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                            if (reportedTotal > 0) total = reportedTotal;
                            if (status == DownloadManager.STATUS_SUCCESSFUL) {
                                emitProgress(downloaded, total);
                                downloading = false;
                                stopPolling();
                                PluginCall finished = activeCall;
                                activeCall = null;
                                installApk(finished);
                                return;
                            }
                            if (status == DownloadManager.STATUS_FAILED) {
                                int reason = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                                fail("Falha no download (motivo " + reason + ").");
                                return;
                            }
                            emitProgress(downloaded, total);
                        } else {
                            emitProgress(0L, total);
                        }
                    } finally {
                        cursor.close();
                    }
                }
                if (System.currentTimeMillis() - startedAt > TIMEOUT_MS) {
                    fail("Tempo esgotado no download da atualizacao.");
                    return;
                }
                if (pollTask == this) handler.postDelayed(this, POLL_MS);
            }
        };
        handler.post(pollTask);
    }

    private void stopPolling() {
        if (pollTask != null) {
            handler.removeCallbacks(pollTask);
            pollTask = null;
        }
    }

    private void stopDownload(boolean removeFile) {
        stopPolling();
        downloading = false;
        if (downloadId != -1L) {
            try {
                DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
                if (manager != null) manager.remove(downloadId);
            } catch (Exception ignored) {}
            downloadId = -1L;
        }
        PluginCall pending = activeCall;
        activeCall = null;
        if (pending != null) pending.reject("CANCELED");
        if (removeFile) {
            File apk = apkFile();
            if (apk != null && apk.exists()) apk.delete();
        }
    }

    private void fail(String message) {
        stopPolling();
        downloading = false;
        downloadId = -1L;
        PluginCall pending = activeCall;
        activeCall = null;
        if (pending != null) pending.reject(message);
    }

    private void installApk(PluginCall call) {
        if (!canInstall()) {
            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("status", "permission");
                call.resolve(ret);
            }
            return;
        }
        Context context = getContext();
        File apk = apkFile();
        if (apk == null || !apk.exists()) {
            if (call != null) call.reject("Arquivo baixado nao encontrado.");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", apk);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, MIME_APK);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.setClipData(ClipData.newRawUri("apk", uri));
            Activity activity = getActivity();
            if (activity != null) {
                activity.startActivity(intent);
            } else {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(intent);
            }
            if (call != null) {
                JSObject ret = new JSObject();
                ret.put("status", "installing");
                call.resolve(ret);
            }
        } catch (Exception error) {
            if (call != null) call.reject("Nao foi possivel abrir o instalador: " + error.getMessage());
        }
    }
}
