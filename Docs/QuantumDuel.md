# Trận đấu Quantum

Mở `Assets/QuantumUser/Scenes/QuantumGameScene.unity` và bấm Play để chạy hai Xandros trên cùng bàn phím. Đây là scene kiểm tra có sàn phẳng, hai biên sân và hai vị trí xuất phát. Phiên local chạy 60 tick mỗi giây.

| Thao tác | P1 | P2 |
| --- | --- | --- |
| Di chuyển | A, D | ←, → |
| Nhảy | Space | ↑ |
| Dash | Shift trái hoặc nhấn hai lần phím di chuyển | Shift phải hoặc nhấn hai lần phím di chuyển |
| Light, Heavy, Punch | M, dấu phẩy, J | Numpad 1, 2, 3 |
| Down Light | S + M | ↓ + Numpad 1 |

Light và Heavy đổi sang biến thể trên không khi võ sĩ đang nhảy. Quantum lưu vị trí, hướng, Ripp, máu, cooldown, điểm và trạng thái đòn đánh trong frame. Mỗi tick xử lý cả hai tư thế trước khi áp sát thương để hai đòn có thể cùng trúng. Hết thời gian, Quantum so điểm và áp dụng cấu hình xử lý hòa của map. Unity đọc frame dự đoán để vẽ võ sĩ và frame đã xác nhận để hiển thị điểm, máu và kết quả. Âm thanh và hiệu ứng trúng đòn dùng event đã xác nhận.

Khi chỉnh Xandros trong MapGridwars hoặc chỉnh clip, mở QuantumGameScene rồi chọn **Tools → Quantum → Bake Xandros duel**. Công cụ lấy thông số di chuyển, máu, Ripp, điểm, chi phí đòn và cooldown từ scene nguồn. Nó lấy mẫu collider ở từng tick đến animation event `FinishAttack` và lưu mẫu vào cấu hình chung của runner. AudioClip, AnimationClip và prefab VFX nằm ở view.

## Phần giữ nguyên hoặc chưa chuyển

- Các map từ menu chính hiện vẫn chạy controller Unity. AI đang dùng NavMesh và animation để chọn, khóa và kết thúc hành động. Chưa có dữ liệu điều hướng Quantum tương ứng cho từng map.
- Sàn di động, tàu, trượt khi giẫm lên đầu, rơi khỏi sân và vị trí hồi sinh phụ thuộc scene. Sân kiểm tra chỉ có sàn tĩnh và hai biên. Hồi sinh ở sân này dùng số tick từ thời lượng death flight. Map gốc còn phụ thuộc animation kết thúc.
- Special, Special Quake và Cyclone dùng nhiều hitbox, Timeline hoặc khóa component. Cần xác định mỗi lần mở lại hitbox được tính là một hit mới thế nào và khoảng tick khóa đối thủ. Kick và Parry chưa có cấu hình tấn công tương ứng trong danh sách đòn của Xandros ở MapGridwars.
- Luồng online hiện dừng ở LoadingOnline. Chưa có bước thống nhất Photon session, map và thứ tự người chơi giữa hai client. Luật hòa trong scene kiểm tra dùng P1 cho vai trò “player” của MapGridwars. Chưa áp dụng quy ước này cho multiplayer.
- Camera sân kiểm tra là camera cố định. Camera điện ảnh, Timeline và UI cuối trận của từng map vẫn chạy trong các scene gốc.
