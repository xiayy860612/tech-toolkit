package tech.toolkit.controlplane.tenantmanager.authserver;

import org.springframework.http.MediaType;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.util.HtmlUtils;

/**
 * The only place credentials are typed. Any failure shows the same message, so the page never
 * reveals whether an account exists, is disabled or is locked.
 */
@Controller
class LoginController {

  @GetMapping(value = "/login", produces = MediaType.TEXT_HTML_VALUE + ";charset=UTF-8")
  @ResponseBody
  String login(@RequestParam(required = false) String error, CsrfToken csrf) {
    String message = error == null ? "" : "<p class=\"error\" role=\"alert\">用户名或密码错误</p>";
    return """
        <!doctype html>
        <html lang="zh-CN">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>登录</title>
          <style>
            body { font-family: system-ui, sans-serif; background: #f5f6f8; display: flex;
                   justify-content: center; padding-top: 12vh; }
            form { background: #fff; padding: 2rem; border-radius: 8px; width: 20rem;
                   box-shadow: 0 1px 3px rgba(0,0,0,.12); }
            h1 { font-size: 1.25rem; margin: 0 0 1rem; }
            label { display: block; font-size: .875rem; margin-top: .75rem; }
            input { width: 100%%; box-sizing: border-box; padding: .5rem; margin-top: .25rem; }
            button { width: 100%%; margin-top: 1.25rem; padding: .6rem; cursor: pointer; }
            .error { color: #b00020; font-size: .875rem; }
          </style>
        </head>
        <body>
          <form method="post" action="/login">
            <h1>登录控制面</h1>
            %s
            <label>用户名或邮箱
              <input name="username" autocomplete="username" required autofocus>
            </label>
            <label>密码
              <input name="password" type="password" autocomplete="current-password" required>
            </label>
            <input type="hidden" name="%s" value="%s">
            <button type="submit">登录</button>
          </form>
        </body>
        </html>
        """
        .formatted(
            message,
            HtmlUtils.htmlEscape(csrf.getParameterName()),
            HtmlUtils.htmlEscape(csrf.getToken()));
  }
}
