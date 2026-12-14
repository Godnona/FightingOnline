using System.Collections.Generic;
using UnityEngine;

public static class BackendGameIds
{
    public const string CharacterRx9 = "char_rx9";
    public const string CharacterXandros = "char_xandros";

    public const string SerumPink = "serum_pink";
    public const string SerumBlue = "serum_blue";
    public const string SerumRed = "serum_red";
    public const string SerumGreen = "serum_green";
    public const string SerumPurple = "serum_purple";

    public static bool IsCharacterId(string characterId)
    {
        return characterId == CharacterRx9 || characterId == CharacterXandros;
    }

    public static bool IsSerumId(string serumId)
    {
        return serumId == SerumPink ||
               serumId == SerumBlue ||
               serumId == SerumRed ||
               serumId == SerumGreen ||
               serumId == SerumPurple;
    }
}

public class GameSession : MonoBehaviour
{
    public static GameSession Instance { get; private set; }

    public GameMode SelectedGameMode { get; private set; } = GameMode.None;
    public string SelectedCharacterId { get; private set; } = string.Empty;
    public IReadOnlyList<string> SelectedSerumIds { get { return selectedSerumIds; } }

    private readonly List<string> selectedSerumIds = new List<string>(3);

    public bool HasSelectedGameMode
    {
        get { return SelectedGameMode != GameMode.None; }
    }

    public bool HasSelectedCharacter
    {
        get { return !string.IsNullOrEmpty(SelectedCharacterId); }
    }

    public static GameSession EnsureExists()
    {
        if (Instance != null)
        {
            return Instance;
        }

        GameSession existingSession = FindFirstObjectByType<GameSession>();
        if (existingSession != null)
        {
            return existingSession;
        }

        GameObject sessionObject = new GameObject("GameSession");
        return sessionObject.AddComponent<GameSession>();
    }

    private void Awake()
    {
        if (Instance != null && Instance != this)
        {
            Destroy(gameObject);
            return;
        }

        Instance = this;
        DontDestroyOnLoad(gameObject);
    }

    public void SelectGameMode(GameMode gameMode)
    {
        if (gameMode == GameMode.None)
        {
            Debug.LogError("GameSession.SelectGameMode was called with GameMode.None.");
            return;
        }

        SelectedGameMode = gameMode;
        ClearSelectedCharacter();
        ClearSelectedSerums();
    }

    public void SelectCharacter(string characterId)
    {
        if (!BackendGameIds.IsCharacterId(characterId))
        {
            Debug.LogError("GameSession.SelectCharacter was called with an invalid character id: " + characterId);
            return;
        }

        SelectedCharacterId = characterId;
    }

    public void ClearSelectedCharacter()
    {
        SelectedCharacterId = string.Empty;
    }

    public void SelectSerums(IEnumerable<string> serumIds)
    {
        if (serumIds == null)
        {
            Debug.LogError("GameSession.SelectSerums was called without serum ids.");
            return;
        }

        List<string> validatedIds = new List<string>(3);
        foreach (string serumId in serumIds)
        {
            if (validatedIds.Count >= 3)
            {
                Debug.LogError("A loadout cannot contain more than three serums.");
                return;
            }

            if (!BackendGameIds.IsSerumId(serumId))
            {
                Debug.LogError("GameSession.SelectSerums received an invalid serum id: " + serumId);
                return;
            }

            validatedIds.Add(serumId);
        }

        selectedSerumIds.Clear();
        selectedSerumIds.AddRange(validatedIds);
    }

    public void ClearSelectedSerums()
    {
        selectedSerumIds.Clear();
    }

    public void ClearSelectedGameMode()
    {
        SelectedGameMode = GameMode.None;
    }

    public void ResetSession()
    {
        SelectedGameMode = GameMode.None;
        SelectedCharacterId = string.Empty;
        selectedSerumIds.Clear();
    }
}
