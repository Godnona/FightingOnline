using Ripp.Social;
using System;
using System.Linq;
using UnityEngine;

namespace Ripp.UiRoomOnline
{
    public sealed class LoadingOnlineController : MonoBehaviour
    {
        [SerializeField] private Transform player1, player2;
        [SerializeField] private GameObject waiting1, waiting2;
        [SerializeField] private RoomPlayerView playerPrefab;
        private LobbyClient client;
        private RoomPlayerView first, second;
        private void Start()
        {
            client = LobbyClient.Instance;
            if (client == null) { Debug.LogWarning("No room connection for LoadingOnline.", this); return; }
            client.RoomChanged += OnRoom;
            client.SelectionChanged += OnSelection;
            Display(client.Room);
        }
        private void OnDestroy()
        {
            if (client != null) { client.RoomChanged -= OnRoom; client.SelectionChanged -= OnSelection; }
        }
        private void OnSelection(SelectionEvent e) { Display(client.Room); }
        private void OnRoom(RoomEvent e) { Display(e?.payload?.room); }
        private void Display(GameRoom room)
        {
            if (first != null) Destroy(first.gameObject);
            if (second != null) Destroy(second.gameObject);
            first = second = null;
            var members = room?.members;
            if (members == null && client != null)
            {
                members = client.SelectionPlayers.Select(player =>
                {
                    var pick = client.CurrentSelection?.players?.FirstOrDefault(item => item.playerId == player.id);
                    return new RoomMember { id = player.id, displayName = player.displayName, avatar = player.avatar,
                        characterId = pick?.characterId, serumIds = pick?.serumIds, ready = pick?.confirmed ?? false };
                }).ToArray();
            }
            bool ready1 = members != null && members.Length > 0 && members[0].ready;
            bool ready2 = members != null && members.Length > 1 && members[1].ready;
            if (waiting1 != null) waiting1.SetActive(!ready1);
            if (waiting2 != null) waiting2.SetActive(!ready2);
            if (playerPrefab == null) return;
            if (ready1 && player1 != null) { first = Instantiate(playerPrefab, player1); first.Bind(members[0].displayName, members[0].characterId, members[0].serumIds); }
            if (ready2 && player2 != null) { second = Instantiate(playerPrefab, player2); second.Bind(members[1].displayName, members[1].characterId, members[1].serumIds); }
        }
    }
}
