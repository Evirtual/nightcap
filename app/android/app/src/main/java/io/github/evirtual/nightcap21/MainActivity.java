package io.github.evirtual.nightcap21;

import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

/**
 * The game draws behind the phone's status and navigation bars and is told how big they are, so it can keep its buttons
 * clear of them. Done here for every phone in the same way, because web views before version 140 report the sizes wrongly.
 */
public class MainActivity extends BridgeActivity {

    private volatile String bars = "0,0,0,0";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getBridge() == null) return;
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WebView web = getBridge().getWebView();
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (view, insets) -> {
            Insets in = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float d = getResources().getDisplayMetrics().density;
            String now = Math.round(in.top / d) + "," + Math.round(in.right / d) + "," + Math.round(in.bottom / d) + "," + Math.round(in.left / d);
            if (!now.equals(bars)) {
                bars = now;
                web.post(() -> web.evaluateJavascript("window.appBars && window.appBars()", null));
            }
            return insets;
        });
    }

    @Override
    protected void load() {
        super.load();
        // Only the game's own page runs in here: links to other sites open in the browser
        getBridge().getWebView().addJavascriptInterface(new Object() {
            @JavascriptInterface
            public String sizes() {
                return bars;
            }
        }, "AndroidBars");
    }
}
