package app.poorflix;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/**
 * PoorFlix para Android — uma casca WebView segura e enxuta em volta do PWA.
 * O app carrega a instância publicada do PoorFlix (BuildConfig.SITE_URL),
 * mantém login local, downloads e reprodução em tela cheia.
 */
public class MainActivity extends Activity {
    private static final int REQUEST_STORAGE = 4101;
    private static final String BG = "#0B171D";

    private WebView webView;
    private FrameLayout root;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private FrameLayout fullscreenContainer;
    private String[] candidateUrls;
    private int candidateIndex = 0;
    private java.util.Set<String> allowedHosts;

    private String pendingDownloadUrl;
    private String pendingDownloadUserAgent;
    private String pendingDownloadContentDisposition;
    private String pendingDownloadMimeType;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        window.setStatusBarColor(Color.parseColor(BG));
        window.setNavigationBarColor(Color.parseColor(BG));

        // O APK tenta primeiro a URL configurada (pré-visualização) e, se ela
        // ainda não estiver publicada, tenta automaticamente o link público.
        String primary = BuildConfig.SITE_URL;
        java.util.LinkedHashSet<String> urls = new java.util.LinkedHashSet<>();
        urls.add(primary);
        if (primary.contains("--preview")) urls.add(primary.replace("--preview", ""));
        else if (primary.contains(".freemilk.app")) urls.add(primary.replace(".freemilk.app", "--preview.freemilk.app"));
        // Alternativas genéricas, caso o link público use outro endereço do FreeMilk.
        urls.add("https://poorflix.freemilk.app/");
        urls.add("https://poorflix--preview.freemilk.app/");
        candidateUrls = urls.toArray(new String[0]);
        allowedHosts = new java.util.HashSet<>();
        for (String candidate : candidateUrls) {
            String host = Uri.parse(candidate).getHost();
            if (host != null) allowedHosts.add(host.toLowerCase(java.util.Locale.ROOT));
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor(BG));
        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor(BG));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " PoorFlixAndroid/1.0");
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);

        CookieManager.getInstance().setAcceptCookie(true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if (scheme == null) return false;
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    String host = uri.getHost();
                    if (host != null && allowedHosts != null) {
                        String normalizedHost = host.toLowerCase(java.util.Locale.ROOT);
                        if (normalizedHost.startsWith("www.")) normalizedHost = normalizedHost.substring(4);
                        if (allowedHosts.contains(normalizedHost)) return false;
                    }
                    openExternal(uri);
                    return true;
                }
                if ("about".equals(scheme) || "blob".equals(scheme) || "data".equals(scheme)) return false;
                openExternal(uri);
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) handleLoadFailure();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                // A página "Site not found" do FreeMilk responde 200; detectamos pelo título.
                String title = view.getTitle();
                if (title != null && title.toLowerCase(java.util.Locale.ROOT).contains("site not found")) {
                    handleLoadFailure();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                fullscreenContainer = new FrameLayout(MainActivity.this);
                fullscreenContainer.setBackgroundColor(Color.BLACK);
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        Gravity.CENTER));
                root.addView(fullscreenContainer, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                webView.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                exitFullscreen();
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                if (url == null || url.startsWith("blob:") || url.startsWith("data:")) {
                    Toast.makeText(MainActivity.this, R.string.download_failed, Toast.LENGTH_SHORT).show();
                    return;
                }
                if (Build.VERSION.SDK_INT < 29
                        && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                    pendingDownloadUrl = url;
                    pendingDownloadUserAgent = userAgent;
                    pendingDownloadContentDisposition = contentDisposition;
                    pendingDownloadMimeType = mimetype;
                    requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQUEST_STORAGE);
                    return;
                }
                enqueueDownload(url, userAgent, contentDisposition, mimetype);
            }
        });

        webView.loadUrl(candidateUrls[0]);
    }

    private void handleLoadFailure() {
        if (webView == null) return;
        if (candidateIndex < candidateUrls.length - 1) {
            candidateIndex += 1;
            webView.loadUrl(candidateUrls[candidateIndex]);
        } else {
            showOfflinePage();
        }
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, R.string.link_error, Toast.LENGTH_SHORT).show();
        }
    }

    private void enqueueDownload(String url, String userAgent, String contentDisposition, String mimetype) {
        try {
            String fileName = URLUtil.guessFileName(url, contentDisposition, mimetype);
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setMimeType(mimetype);
            if (userAgent != null) request.addRequestHeader("User-Agent", userAgent);
            request.setTitle(fileName);
            request.setDescription(getString(R.string.download_description));
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager == null) throw new IllegalStateException("DownloadManager indisponível");
            manager.enqueue(request);
            Toast.makeText(this, R.string.download_started, Toast.LENGTH_SHORT).show();
        } catch (Exception exception) {
            Toast.makeText(this, R.string.download_failed, Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQUEST_STORAGE) return;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (granted && pendingDownloadUrl != null) {
            enqueueDownload(pendingDownloadUrl, pendingDownloadUserAgent, pendingDownloadContentDisposition, pendingDownloadMimeType);
        } else if (!granted) {
            Toast.makeText(this, R.string.download_permission, Toast.LENGTH_SHORT).show();
        }
        pendingDownloadUrl = null;
        pendingDownloadUserAgent = null;
        pendingDownloadContentDisposition = null;
        pendingDownloadMimeType = null;
    }

    private void exitFullscreen() {
        if (customView == null) return;
        if (fullscreenContainer != null) root.removeView(fullscreenContainer);
        fullscreenContainer = null;
        customView = null;
        if (webView != null) webView.setVisibility(View.VISIBLE);
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
    }

    private void showOfflinePage() {
        candidateIndex = 0;
        String base = BuildConfig.SITE_URL;
        String escaped = base.replace("\\", "\\\\").replace("'", "\\'");
        String html = "<!doctype html><html lang=\"pt-BR\"><head><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                + "<style>html,body{margin:0;height:100%;background:#0B171D;color:#F7EFE1;font-family:system-ui,sans-serif}"
                + "body{display:grid;place-items:center;padding:24px;box-sizing:border-box}"
                + ".box{max-width:360px;text-align:center}.mark{display:inline-grid;place-items:center;width:74px;height:56px;"
                + "border-radius:18px;background:#F5B942;color:#0C1A21;font-size:26px;margin-bottom:18px}"
                + "h1{font-size:30px;margin:0 0 10px;letter-spacing:-.02em}p{color:#B6C4C6;line-height:1.6;margin:0 0 22px}"
                + "button{border:0;border-radius:999px;padding:14px 22px;background:#F5B942;color:#0C1A21;font-weight:700;font-size:15px}</style>"
                + "</head><body><div class=\"box\"><div class=\"mark\">▶</div><h1>PoorFlix</h1>"
                + "<p>Não foi possível conectar ao acervo agora. Verifique sua internet e tente de novo.</p>"
                + "<button onclick=\"window.location.href='" + escaped + "'\">Tentar novamente</button>"
                + "</div></body></html>";
        webView.loadDataWithBaseURL(base, html, "text/html", "utf-8", null);
    }

    @Override
    public void onBackPressed() {
        if (customView != null) {
            exitFullscreen();
            return;
        }
        if (webView == null) {
            finish();
            return;
        }
        // Deixa o app decidir primeiro (fechar player, busca, modal ou voltar uma rota).
        webView.evaluateJavascript(
                "(function(){try{return window.PoorFlixBack ? window.PoorFlixBack() === true : false;}catch(e){return false;}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if ("true".equals(value)) return;
                        if (webView != null && webView.canGoBack()) webView.goBack();
                        else finish();
                    }
                });
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
