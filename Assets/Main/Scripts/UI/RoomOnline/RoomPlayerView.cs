using TMPro;
using UnityEngine;

namespace Ripp.UiRoomOnline
{
    public sealed class RoomPlayerView : MonoBehaviour
    {
        [SerializeField] private TMP_Text playerName;
        [SerializeField] private TMP_Text characterName;
        [SerializeField] private TMP_Text serumNames;

        public void Bind(string displayName, string characterId = null, string[] serumIds = null)
        {
            if (playerName != null) playerName.text = displayName ?? string.Empty;
            if (characterName != null)
            {
                characterName.text = string.IsNullOrEmpty(characterId) ? string.Empty : "Char: " + characterId;
                if (serumNames == null && serumIds != null && serumIds.Length > 0)
                    characterName.text += "\nSerums: " + string.Join(", ", serumIds);
            }
            if (serumNames != null) serumNames.text = serumIds == null ? string.Empty : string.Join(", ", serumIds);
        }
    }
}
