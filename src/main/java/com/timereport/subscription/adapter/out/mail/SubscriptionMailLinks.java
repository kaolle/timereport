package com.timereport.subscription.adapter.out.mail;

import java.net.URI;

final class SubscriptionMailLinks {
    private SubscriptionMailLinks() {}

    static String html(String text, String manageUrl) {
        String paragraphs = escape(text.replace("Logga in och hantera abonnemang:\n" + manageUrl, ""))
                .replace("\n\n", "</p><p>").replace("\n", "<br>");
        return "<!doctype html><html lang=\"sv\"><body style=\"font-family:Arial,sans-serif;color:#183b35\">"
                + "<main style=\"max-width:560px;margin:auto;padding:24px\"><h1>Tidrapporten</h1><p>" + paragraphs
                + "</p><p><a href=\"" + escape(manageUrl)
                + "\" style=\"display:inline-block;padding:14px 20px;background:#20594a;color:#fff;border-radius:8px;text-decoration:none\">"
                + "Logga in och hantera abonnemang</a></p></main></body></html>";
    }

    private static String escape(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("\"", "&quot;").replace("'", "&#39;");
    }

    static String manage(String publicUrl) {
        var origin = URI.create(publicUrl);
        boolean local = "localhost".equals(origin.getHost()) || "127.0.0.1".equals(origin.getHost())
                || "::1".equals(origin.getHost()) || "[::1]".equals(origin.getHost());
        if (origin.getHost() == null || origin.getUserInfo() != null || origin.getQuery() != null
                || origin.getFragment() != null || origin.getPath() != null && !origin.getPath().isEmpty()
                && !origin.getPath().equals("/") || !(origin.getScheme().equals("https")
                || origin.getScheme().equals("http") && local))
            throw new IllegalArgumentException("PUBLIC_URL must be an HTTPS origin or localhost");
        return publicUrl.replaceAll("/$", "") + "/?subscription=manage";
    }
}
