package com.momentum.planner;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MomentumGooglePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
