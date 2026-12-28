package local.todoflow.next;

import android.annotation.TargetApi;
import android.app.Activity;
import android.credentials.Credential;
import android.credentials.CredentialManager;
import android.credentials.CredentialOption;
import android.credentials.GetCredentialException;
import android.credentials.GetCredentialRequest;
import android.credentials.GetCredentialResponse;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.OutcomeReceiver;

// Uses Android 14+ platform CredentialManager directly to invoke Google's native
// account picker bottom sheet without bundling AndroidX/Play Services AARs.
// Wire constants match com.google.android.libraries.identity.googleid 1.1.1.
@TargetApi(34)
final class NativeGoogleLogin {
    static final String TYPE_GOOGLE_ID =
            "com.google.android.libraries.identity.googleid.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL";
    private static final String TYPE_GOOGLE_SIWG =
            "com.google.android.libraries.identity.googleid.TYPE_GOOGLE_ID_TOKEN_SIWG_CREDENTIAL";
    private static final String KEY_SUBTYPE =
            "com.google.android.libraries.identity.googleid.BUNDLE_KEY_GOOGLE_ID_TOKEN_SUBTYPE";
    private static final String KEY_SERVER_CLIENT_ID =
            "com.google.android.libraries.identity.googleid.siwg.BUNDLE_KEY_SERVER_CLIENT_ID";
    private static final String KEY_AUTO_SELECT =
            "com.google.android.libraries.identity.googleid.siwg.BUNDLE_KEY_AUTO_SELECT_ENABLED";
    private static final String KEY_ID_TOKEN =
            "com.google.android.libraries.identity.googleid.BUNDLE_KEY_ID_TOKEN";

    interface Callback {
        void onToken(String googleIdToken);
        void onCanceled();
        void onUnavailable();
    }

    static CancellationSignal signIn(Activity activity, String webClientId, Callback callback) {
        CredentialManager manager = activity.getSystemService(CredentialManager.class);
        if (manager == null || !CloudTransport.validWebClientId(webClientId)) {
            callback.onUnavailable();
            return null;
        }
        Bundle data = new Bundle();
        data.putString(KEY_SERVER_CLIENT_ID, webClientId);
        data.putBoolean(KEY_AUTO_SELECT, true);
        data.putString(KEY_SUBTYPE, TYPE_GOOGLE_SIWG);
        CredentialOption option = new CredentialOption.Builder(TYPE_GOOGLE_ID, data, new Bundle(data))
                .setIsSystemProviderRequired(true)
                .build();
        GetCredentialRequest request = new GetCredentialRequest.Builder(new Bundle())
                .addCredentialOption(option)
                .build();
        CancellationSignal cancel = new CancellationSignal();
        try {
            manager.getCredential(activity, request, cancel, activity.getMainExecutor(),
                    new OutcomeReceiver<GetCredentialResponse, GetCredentialException>() {
                        @Override public void onResult(GetCredentialResponse response) {
                            Credential credential = response == null ? null : response.getCredential();
                            if (credential != null && TYPE_GOOGLE_ID.equals(credential.getType())) {
                                String token = credential.getData().getString(KEY_ID_TOKEN);
                                if (token != null && !token.isEmpty()) {
                                    callback.onToken(token);
                                    return;
                                }
                            }
                            callback.onUnavailable();
                        }
                        @Override public void onError(GetCredentialException error) {
                            if (error != null && GetCredentialException.TYPE_USER_CANCELED.equals(error.getType())) {
                                callback.onCanceled();
                            } else {
                                callback.onUnavailable();
                            }
                        }
                    });
            return cancel;
        } catch (Throwable ignored) {
            callback.onUnavailable();
            return null;
        }
    }
}
