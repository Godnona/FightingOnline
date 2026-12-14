using UnityEngine;

public class CharacterSelectManager : MonoBehaviour
{
    [SerializeField] private GameFlowSceneLoader sceneLoader;
    [SerializeField] private string defaultCharacterId = string.Empty;

    private string selectedCharacterId = string.Empty;

    public string SelectedCharacterId
    {
        get { return selectedCharacterId; }
    }

    private void Awake()
    {
        if (sceneLoader == null)
        {
            sceneLoader = GameFlowSceneLoader.EnsureExists();
        }

        GameSession.EnsureExists();
    }

    private void Start()
    {
        if (!string.IsNullOrEmpty(defaultCharacterId))
        {
            SelectCharacter(defaultCharacterId);
        }

        GameSession session = GameSession.EnsureExists();
        if (!session.HasSelectedGameMode)
        {
            Debug.LogError("Character Select was opened without a selected GameMode. Return to Main Menu and choose a mode first.");
        }
    }

    public void SelectCharacter(string characterId)
    {
        if (!BackendGameIds.IsCharacterId(characterId))
        {
            selectedCharacterId = string.Empty;
            GameSession.EnsureExists().ClearSelectedCharacter();
            Debug.LogError("Cannot select character. Unknown backend character id: " + characterId);
            return;
        }

        selectedCharacterId = characterId;
        GameSession.EnsureExists().SelectCharacter(characterId);
        Debug.Log("Selected character id: " + selectedCharacterId);
    }

    public void ConfirmSelection()
    {
        GameSession session = GameSession.EnsureExists();

        if (session.SelectedGameMode == GameMode.GridWarsOnline)
        {
            var online = GetComponent<Ripp.UiRoomOnline.OnlineSelectionController>();
            if (online == null) online = gameObject.AddComponent<Ripp.UiRoomOnline.OnlineSelectionController>();
            online.Ready();
            return;
        }

        if (!session.HasSelectedGameMode)
        {
            Debug.LogError("Cannot confirm character selection because no GameMode is selected.");
            return;
        }

        if (string.IsNullOrEmpty(selectedCharacterId))
        {
            Debug.LogError("Cannot confirm character selection because no character has been selected.");
            return;
        }

        session.SelectCharacter(selectedCharacterId);

        if (sceneLoader == null)
        {
            sceneLoader = GameFlowSceneLoader.EnsureExists();
        }

        sceneLoader.LoadGameplayScene(session.SelectedGameMode);
    }

    public void BackToMainMenu()
    {
        GameSession session = GameSession.EnsureExists();
        session.ResetSession();

        if (sceneLoader == null)
        {
            sceneLoader = GameFlowSceneLoader.EnsureExists();
        }

        sceneLoader.LoadMainMenuScene();
    }
}
