package com.onurbaykal.okey;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.games.GamesSignInClient;
import com.google.android.gms.games.PlayGames;

/**
 * Google Play Games sign-in for the web layer. Play Games signs players in by itself when
 * the app starts; this hands the game a one-time code that proves to our server who that is.
 */
@CapacitorPlugin(name = "PlayGames")
public class PlayGamesPlugin extends Plugin {

    /** Whether the build was given a Play Games project (see app/build.gradle). */
    @PluginMethod
    public void available(PluginCall call) {
        JSObject res = new JSObject();
        res.put("available", ready());
        call.resolve(res);
    }

    /**
     * Resolves { code } with a server auth code, or an empty object when nobody is signed in.
     * ask: true shows Google's sign-in if needed (after a button tap); false stays silent.
     */
    @PluginMethod
    public void serverCode(PluginCall call) {
        String clientId = getContext().getString(R.string.play_games_server_client_id);
        if (!ready()) {
            call.reject("Play Games is not set up in this build");
            return;
        }
        boolean ask = Boolean.TRUE.equals(call.getBoolean("ask", false));
        GamesSignInClient client = PlayGames.getGamesSignInClient(getActivity());
        client.isAuthenticated().addOnCompleteListener(check -> {
            if (check.isSuccessful() && check.getResult().isAuthenticated()) {
                sendCode(client, clientId, call);
            } else if (ask) {
                client.signIn().addOnCompleteListener(signIn -> {
                    if (signIn.isSuccessful() && signIn.getResult().isAuthenticated()) sendCode(client, clientId, call);
                    else call.resolve(new JSObject());
                });
            } else {
                call.resolve(new JSObject());
            }
        });
    }

    private void sendCode(GamesSignInClient client, String clientId, PluginCall call) {
        client.requestServerSideAccess(clientId, false).addOnCompleteListener(task -> {
            if (!task.isSuccessful()) {
                Exception e = task.getException();
                call.reject(e == null ? "no server code" : String.valueOf(e.getMessage()));
                return;
            }
            JSObject res = new JSObject();
            res.put("code", task.getResult());
            call.resolve(res);
        });
    }

    private boolean ready() {
        return MainActivity.playGamesSetUp(getContext());
    }
}
