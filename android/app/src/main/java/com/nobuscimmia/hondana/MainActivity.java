package com.nobuscimmia.hondana;

import android.os.Bundle;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Android ingrandisce il testo delle app seguendo la "dimensione carattere" del telefono:
        // con il carattere grande la grafica di Hondana si sfasciava. Teniamo il testo al 100%.
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebSettings settings = getBridge().getWebView().getSettings();
            settings.setTextZoom(100);
        }
    }
}
