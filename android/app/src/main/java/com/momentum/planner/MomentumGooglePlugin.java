package com.momentum.planner;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import androidx.activity.result.ActivityResult;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;

@CapacitorPlugin(name = "MomentumGoogle")
public class MomentumGooglePlugin extends Plugin {
    private static final String DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
    private static final String CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";

    private Scope[] scopesFor(String kind) {
        if ("calendar".equals(kind)) {
            return new Scope[] { new Scope(CALENDAR_SCOPE) };
        }
        return new Scope[] {
            new Scope("openid"),
            new Scope("email"),
            new Scope("profile"),
            new Scope(DRIVE_SCOPE)
        };
    }

    private String tokenScope(String kind) {
        if ("calendar".equals(kind)) {
            return "oauth2:" + CALENDAR_SCOPE;
        }
        return "oauth2:openid email profile " + DRIVE_SCOPE;
    }

    @PluginMethod
    public void getAccessToken(PluginCall call) {
        String clientId = call.getString("clientId", "").trim();
        String kind = call.getString("kind", "drive");
        if (clientId.isEmpty()) {
            call.reject("Add your Google OAuth Client ID first.");
            return;
        }
        Scope[] scopes = scopesFor(kind);
        GoogleSignInAccount account = GoogleSignIn.getLastSignedInAccount(getContext());
        if (account != null && GoogleSignIn.hasPermissions(account, scopes)) {
            fetchToken(call, account, tokenScope(kind));
            return;
        }
        GoogleSignInOptions options = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestEmail()
            .requestIdToken(clientId)
            .requestScopes(scopes[0], java.util.Arrays.copyOfRange(scopes, 1, scopes.length))
            .build();
        startActivityForResult(call, GoogleSignIn.getClient(getActivity(), options).getSignInIntent(), "onSignIn");
    }

    @ActivityCallback
    private void onSignIn(PluginCall call, ActivityResult result) {
        try {
            GoogleSignInAccount account = GoogleSignIn.getSignedInAccountFromIntent(result.getData()).getResult(ApiException.class);
            fetchToken(call, account, tokenScope(call.getString("kind", "drive")));
        } catch (ApiException error) {
            call.reject("Google sign-in was not completed (code " + error.getStatusCode() + "). Check the Android OAuth client and try again.");
        }
    }

    private void fetchToken(PluginCall call, GoogleSignInAccount account, String scope) {
        if (account.getAccount() == null) {
            call.reject("Google did not return an Android account.");
            return;
        }
        new Thread(() -> {
            try {
                String token = GoogleAuthUtil.getToken(getContext().getApplicationContext(), account.getAccount(), scope);
                JSObject result = new JSObject();
                result.put("accessToken", token);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Google authorization failed: " + error.getMessage());
            }
        }).start();
    }
}
