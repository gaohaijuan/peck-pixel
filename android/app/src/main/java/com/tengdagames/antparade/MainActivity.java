package com.tengdagames.antparade;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 自己写的原生小插件要在 super.onCreate 之前登记
        registerPlugin(PrivacyBridge.class);
        super.onCreate(savedInstanceState);
    }
}
