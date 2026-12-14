# Cấu trúc UI Friends

Runtime Friends được tạo tự động trên cùng GameObject với `ApiBootstrap`. Friend Panel chỉ hiển thị
dữ liệu từ `FriendsRuntime.Store`; đóng panel không đóng WebSocket.

## Hierarchy đề xuất

```text
FriendPanel
├── Header
│   ├── Title Friends
│   ├── ConnectionStateText
│   └── CloseButton
├── Tabs
│   ├── FriendsTabButton
│   ├── RequestsTabButton
│   │   └── RequestBadgeText
│   └── AddFriendTabButton
├── FeedbackText
├── FriendsTabRoot
│   ├── FriendsScrollView
│   │   └── Viewport/Content
│   └── FriendsEmptyState
├── RequestsTabRoot
│   ├── IncomingTitle
│   ├── IncomingScrollView/Viewport/Content
│   ├── IncomingEmptyState
│   ├── OutgoingTitle
│   ├── OutgoingScrollView/Viewport/Content
│   └── OutgoingEmptyState
├── SearchTabRoot
│   ├── SearchInput
│   ├── SearchScrollView/Viewport/Content
│   └── SearchEmptyState
└── RemoveConfirmationRoot
    ├── MessageText
    ├── ConfirmButton
    └── CancelButton

FriendNotificationRoot
├── MessageText
└── FriendNotificationPresenter
```

## Prefab item

### FriendListItem

```text
FriendListItem
├── Avatar
├── StatusIndicator
├── DisplayNameText
├── StatusText
└── RemoveButton
```

Gắn `FriendListItemView` và map các field tương ứng. Ba màu presence mặc định là xanh cho Online,
vàng cho In Match và xám cho Offline.

### FriendRequestItem

```text
FriendRequestItem
├── Avatar
├── DisplayNameText
├── SentAtText
├── PrimaryButton
│   └── Label
└── SecondaryButton
    └── Label
```

Gắn `FriendRequestItemView`. Incoming dùng Accept và Decline; Outgoing dùng Cancel và tự ẩn nút phụ.

### FriendSearchResultItem

```text
FriendSearchResultItem
├── Avatar
├── DisplayNameText
├── RelationshipText
└── ActionButton
    └── Label
```

Gắn `FriendSearchResultItemView`. Nút tự đổi giữa Add Friend, Accept, Pending và Friends.

## Gắn FriendPanelController

1. Gắn `FriendPanelController` lên `FriendPanel` hoặc một object luôn active bên cạnh panel.
2. Map ba tab root, các Content transform, empty states và ba item prefab.
3. Nối các tab button lần lượt tới `ShowFriendsTab`, `ShowRequestsTab`, `ShowSearchTab`.
4. Nối nút mở Friends tới `Open`, nút đóng tới `Close`, nút refresh tùy chọn tới `Refresh`.
5. Map `RemoveConfirmationRoot` để thao tác xóa bạn luôn có bước xác nhận.
6. Gắn `FriendNotificationPresenter` trên một object luôn active; `root` của presenter nên là object con.

`Friend List Box` hiện có trong Main Menu có thể dùng làm nút mở panel hoặc visual container. Không gắn
networking trực tiếp vào object này; networking đã được quản lý bởi `FriendsRuntime`.
