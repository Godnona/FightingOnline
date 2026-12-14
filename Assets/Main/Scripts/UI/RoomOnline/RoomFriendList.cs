using System;
using Ripp.Social;
using UnityEngine;
using UnityEngine.Events;
using UnityEngine.UI;

namespace Ripp.UiRoomOnline
{
    [Serializable] public sealed class PlayerIdEvent : UnityEvent<string> { }

    public sealed class RoomFriendList : MonoBehaviour
    {
        [SerializeField] private Transform content;
        [SerializeField] private RoomFriendView friendPrefab;
        [SerializeField] private PlayerIdEvent inviteRequested;
        private FriendsRuntime runtime;

        private void OnEnable() { ConfigureLayout(); TryAttach(); }
        private void ConfigureLayout()
        {
            if (content == null) return;
            var layout = content.GetComponent<VerticalLayoutGroup>();
            if (layout == null) layout = content.gameObject.AddComponent<VerticalLayoutGroup>();
            layout.childAlignment = TextAnchor.UpperCenter;
            layout.childControlWidth = true;
            layout.childControlHeight = true;
            layout.childForceExpandWidth = true;
            layout.childForceExpandHeight = false;
            layout.spacing = 8;
            var fitter = content.GetComponent<ContentSizeFitter>();
            if (fitter == null) fitter = content.gameObject.AddComponent<ContentSizeFitter>();
            fitter.verticalFit = ContentSizeFitter.FitMode.PreferredSize;
        }
        private void Update() { if (runtime == null) TryAttach(); }
        private void OnDisable()
        {
            if (runtime != null) runtime.Store.Changed -= Rebuild;
            runtime = null;
            Clear();
        }
        private void TryAttach()
        {
            if (runtime != null || FriendsRuntime.Instance == null) return;
            runtime = FriendsRuntime.Instance;
            runtime.Store.Changed += Rebuild;
            Rebuild();
        }
        private void Rebuild()
        {
            Clear();
            if (runtime == null || content == null || friendPrefab == null) return;
            // FriendsStore orders online, in-match, then offline, and sorts names within each group.
            foreach (var friend in runtime.Store.Friends)
            {
                var item = Instantiate(friendPrefab, content);
                var size = item.GetComponent<LayoutElement>();
                if (size == null) size = item.gameObject.AddComponent<LayoutElement>();
                size.preferredHeight = Mathf.Max(1, ((RectTransform)friendPrefab.transform).rect.height);
                item.Bind(friend, runtime.Store.GetPresence(friend.id), id => inviteRequested?.Invoke(id));
            }
        }
        private void Clear()
        {
            if (content == null) return;
            for (int i = content.childCount - 1; i >= 0; i--)
            {
                var view = content.GetChild(i).GetComponent<RoomFriendView>();
                if (view == null) continue;
                view.gameObject.SetActive(false);
                Destroy(view.gameObject);
            }
        }
    }
}
