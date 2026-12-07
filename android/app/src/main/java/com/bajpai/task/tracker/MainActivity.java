package com.bajpai.task.tracker;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TaskFolderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
