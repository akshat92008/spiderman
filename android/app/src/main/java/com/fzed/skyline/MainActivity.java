package com.fzed.skyline;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.net.Uri;
import android.graphics.Color;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;

public final class MainActivity extends Activity {
    private WebView web;
    private FrameLayout root;
    private Uri origin;
    private String server="";
    private boolean errorOpen=false;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        root=new FrameLayout(this);root.setBackgroundColor(Color.rgb(11,16,27));setContentView(root);
        immersive();
        server=getPreferences(MODE_PRIVATE).getString("server",BuildConfig.GAME_URL);
        if(valid(server)) open(server); else chooseServer();
    }
    private boolean valid(String url) {
        try {Uri u=Uri.parse(url);return "https".equalsIgnoreCase(u.getScheme())&&u.getHost()!=null&&!u.getHost().isEmpty()&&u.getUserInfo()==null;}
        catch(Exception e){return false;}
    }
    private boolean sameOrigin(Uri u) {
        return origin!=null&&"https".equalsIgnoreCase(u.getScheme())&&u.getHost()!=null&&u.getHost().equalsIgnoreCase(origin.getHost())&&port(u)==port(origin);
    }
    private int port(Uri u){return u.getPort()==-1?443:u.getPort();}
    private void immersive(){
        if(android.os.Build.VERSION.SDK_INT>=30){
            WindowInsetsController c=getWindow().getInsetsController();
            if(c!=null){c.hide(WindowInsets.Type.systemBars());c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);}
        }else getWindow().getDecorView().setSystemUiVisibility(5894);
    }
    @Override public void onWindowFocusChanged(boolean focused){super.onWindowFocusChanged(focused);if(focused)immersive();}
    private void chooseServer(){
        EditText field=new EditText(this);field.setSingleLine(true);field.setInputType(17);field.setHint("https://your-game.example");field.setText(server);
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle("Connect to Skyline").setMessage("Enter the HTTPS address of the deployed game. This Android test client requires an internet connection.").setView(field).setPositiveButton("Connect",null).setNegativeButton("Cancel",(d,w)->{if(web==null)finish();}).create();
        dialog.setOnShowListener(d->dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{String next=field.getText().toString().trim();if(!valid(next)){field.setError("Use a valid HTTPS game URL");return;}dialog.dismiss();open(next);}));
        dialog.show();
    }
    private void disposeWeb(){if(web!=null){WebView old=web;web=null;root.removeView(old);old.stopLoading();old.destroy();}}
    private void open(String url){
        disposeWeb();server=url;origin=Uri.parse(url);getPreferences(MODE_PRIVATE).edit().putString("server",url).apply();
        web=new WebView(this);web.setBackgroundColor(Color.rgb(11,16,27));web.setOverScrollMode(View.OVER_SCROLL_NEVER);web.setLayerType(View.LAYER_TYPE_HARDWARE,null);
        WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setUseWideViewPort(true);s.setLoadWithOverviewMode(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setMediaPlaybackRequiresUserGesture(true);s.setSupportMultipleWindows(false);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setBuiltInZoomControls(false);s.setDisplayZoomControls(false);s.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return !sameOrigin(r.getUrl());}
            @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame())showError("Game could not load. Check your connection and deployment address.");}
            @Override public void onReceivedHttpError(WebView v,WebResourceRequest r,WebResourceResponse e){if(r.isForMainFrame()&&e.getStatusCode()>=400)showError("The game server returned HTTP "+e.getStatusCode()+".");}
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){disposeWeb();showError("The graphics process stopped. Try reopening the game.");return true;}
        });
        root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        Uri start=origin.buildUpon().fragment(null).appendQueryParameter("touch","1").appendQueryParameter("quality","low").build();web.loadUrl(start.toString());immersive();
    }
    private void showError(String message){
        if(errorOpen||isFinishing())return;errorOpen=true;
        AlertDialog d=new AlertDialog.Builder(this).setTitle("Skyline connection").setMessage(message).setPositiveButton("Retry",(x,y)->open(server)).setNeutralButton("Change server",(x,y)->chooseServer()).setNegativeButton("Close",(x,y)->finish()).create();
        d.setOnDismissListener(x->errorOpen=false);d.show();
    }
    @Override protected void onPause(){if(web!=null){web.evaluateJavascript("window.dispatchEvent(new Event('blur'))",null);web.onPause();web.pauseTimers();}super.onPause();}
    @Override protected void onResume(){super.onResume();if(web!=null){web.resumeTimers();web.onResume();}immersive();}
    @Override public void onBackPressed(){new AlertDialog.Builder(this).setTitle("Skyline").setItems(new String[]{"Return to game","Reload game","Change server","Exit"},(d,i)->{if(i==1&&valid(server))open(server);else if(i==2)chooseServer();else if(i==3)finish();}).show();}
    @Override protected void onDestroy(){disposeWeb();super.onDestroy();}
}
