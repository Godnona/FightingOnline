# Setup đăng nhập Google, Facebook và Apple

## Chạy trong Unity Editor

1. Thêm `FacebookLoginController` vào một Empty GameObject.
2. Gán `LoginBtnFacebook` vào **Login Button**, gán text `ErrorAlertText` vào **Alert Text**.
3. Trong On Click của `LoginBtnFacebook`, chọn `FacebookLoginController.LoginWithFacebook`.
4. Thêm `GoogleLoginController` vào một Empty GameObject khác.
5. Gán `LoginBtnGG` và `ErrorAlertText` tương tự.
6. Trong On Click của `LoginBtnGG`, chọn `GoogleLoginController.LoginWithGoogle`.
7. Trên Windows Editor, hai nút dùng browser OAuth PKCE thật. Backend staging phải tắt chế độ mock
   và có đầy đủ OAuth client ID/secret của provider. Không bật `Use Mock Token In Editor`; tuỳ chọn
   này chỉ là fallback debug cho Unity Editor trên nền tảng không phải Windows.

Khi backend trả về thành công, cả hai script đều lưu `PlayerSession`, lưu token API và chuyển tới
`MainMenuScene`. Tên do backend tạo sẽ xuất hiện trên Main Menu.

## Facebook thật

Project đã có Facebook SDK. Cấu hình app trong `Facebook > Edit Settings`, bao gồm Facebook App ID,
Client Token, Android package/signature hoặc iOS bundle ID.

Trên backend, đặt:

```env
FACEBOOK_APP_ID=<facebook-app-id>
FACEBOOK_APP_SECRET=<facebook-app-secret>
```

Trong bản Android/iOS/Windows, script tự khởi tạo SDK, xin quyền `public_profile` và `email`, rồi gửi
Facebook access token tới `POST /auth/facebook`. Không đưa App Secret vào Unity project.

## Google thật

Project hiện chưa có Google Sign-In SDK. Import Google Sign-In for Unity, sau đó:

1. Vào `Project Settings > Player > Scripting Define Symbols`.
2. Thêm define `GOOGLE_SIGN_IN` cho Android/iOS.
3. Trên component `GoogleLoginController`, nhập **Web Client ID** — OAuth client có type
   `Web application`, không phải Android client ID.
4. Cấu hình đúng package name, SHA-1/SHA-256 signing certificate và iOS URL scheme theo Google SDK.
5. Trên backend, đặt `GOOGLE_CLIENT_IDS` chứa cùng Web Client ID rồi deploy lại.

Script yêu cầu `RequestIdToken = true` và gửi `GoogleSignInUser.IdToken` tới `POST /auth/google`.
Không gửi access token hoặc server auth code vào endpoint này.

Nếu dùng SDK Google khác, không cần define `GOOGLE_SIGN_IN`: từ callback của SDK, lấy ID token và gọi
`GoogleLoginController.SubmitGoogleIdToken(idToken)`.

## Google và Facebook trên PC (Windows/Unity Editor Windows)

Hai nút Google/Facebook tự chuyển sang browser OAuth PKCE trên Windows:

1. Game mở `GET /auth/google/web` hoặc `GET /auth/facebook/web` trong trình duyệt hệ thống.
   Game không gọi trực tiếp route callback của provider.
2. Game tạo `codeVerifier`, gửi `codeChallenge` SHA-256, `state` và một callback localhost dạng
   `http://127.0.0.1:<port>/callback`.
3. Google gọi `https://api.example.com/auth/google/callback` (thay bằng tên miền của bạn; Facebook gọi callback tương
   ứng) ở backend. Sau khi đổi authorization code của provider, backend chuyển trình duyệt về
   callback localhost của game cùng `code` và `state`.
4. Game kiểm tra `state`, rồi đổi code qua `POST /auth/google/web/token` hoặc
   `POST /auth/facebook/web/token` với JSON `{ code, codeVerifier, deviceInfo }`.

Không thêm client secret vào Unity. Callback localhost chỉ sống trong lúc cửa sổ đăng nhập chờ kết quả
và tự hết hạn sau 180 giây. Android/iOS vẫn dùng SDK native và endpoint token hiện có.

Với Google, Authorized redirect URI trên OAuth Web client phải khớp chính xác:

```text
https://api.example.com/auth/google/callback
```

Nếu `/auth/google/web` không chuyển sang `accounts.google.com`, kiểm tra cấu hình Google OAuth và chế
độ mock trên backend. Nếu Google đã đăng nhập nhưng route callback trả lỗi, lấy `x-request-id` của phản
hồi callback và kiểm tra log backend theo request ID đó.

## Apple

- Test JSON API trên staging: gọi `ApiBootstrap.Api.Auth.LoginWithAppleAsync("mock:<user>")`.
- Khi có identity token thật từ Apple SDK, truyền token đó vào cùng method.
- Backend hiện chỉ có `POST /auth/apple`; không có Apple web-login/PKCE route. Tích hợp Sign in with
  Apple bằng SDK native, lấy `identityToken`, rồi gọi `LoginWithAppleAsync(identityToken)`.
- Không đưa Apple private key hoặc client secret vào Unity project.
