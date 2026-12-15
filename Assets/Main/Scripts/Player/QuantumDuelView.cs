using Photon.Deterministic;
using Quantum;
using UnityEngine;

// Scene presentation for the local Quantum runner. The sprite objects have no gameplay components.
public unsafe sealed class QuantumDuelView : MonoBehaviour
{
    public AnimationClip Idle, Run, Jump, Fall, Hit;
    public AnimationClip[] Moves;
    public AudioClip[] AttackSounds;
    public float[] AttackVolumes;
    public AudioClip HitSound;
    public float HitVolume = 1f;
    public GameObject HitEffect;

    private readonly SpriteRenderer[] sprites = new SpriteRenderer[2];
    private readonly DuelKeyboard[] keyboards = { new DuelKeyboard(true), new DuelKeyboard(false) };
    private AudioSource audioSource;

    private void Awake()
    {
        for (int i = 0; i < sprites.Length; i++)
        {
            var actor = new GameObject("Xandros " + (i + 1));
            actor.transform.SetParent(transform, false);
            sprites[i] = actor.AddComponent<SpriteRenderer>();
        }
        sprites[1].color = new Color(.65f, .85f, 1f);
        audioSource = gameObject.AddComponent<AudioSource>();
    }

    private void OnEnable()
    {
        QuantumCallback.Subscribe(this, (CallbackPollInput c) => Poll(c));
        QuantumEvent.Subscribe(this, (EventDuelHit e) => PresentHit(e));
        QuantumEvent.Subscribe(this, (EventDuelAttackStarted e) => {
            if (e.Game != QuantumRunner.Default?.Game) return;
            int move = (int)e.Move;
            if (AttackSounds[move] != null)
                audioSource.PlayOneShot(AttackSounds[move], AttackVolumes[move]);
        });
    }

    private void OnDisable()
    {
        QuantumCallback.UnsubscribeListener(this);
        QuantumEvent.UnsubscribeListener(this);
    }

    private void Update()
    {
        foreach (var keyboard in keyboards) keyboard.Sample();
    }

    private void Poll(CallbackPollInput poll)
    {
        if (!poll.Game.Configurations.Runtime.EnableDuel || poll.PlayerSlot >= keyboards.Length) return;
        poll.SetInput(keyboards[poll.PlayerSlot].Consume(), DeterministicInputFlags.Repeatable);
    }

    private void LateUpdate()
    {
        var frame = QuantumRunner.Default?.Game?.Frames.Predicted;
        if (frame == null || !frame.Global->DuelStarted) return;
        var rules = frame.RuntimeConfig.Duel;
        for (int i = 0; i < sprites.Length; i++)
        {
            var fighter = frame.Global->DuelFighters[i];
            var sprite = sprites[i];
            sprite.enabled = fighter.Health > 0;
            sprite.transform.position = Position(fighter);
            sprite.flipX = fighter.Facing < 0;

            var clip = Idle;
            int tick = frame.Number;
            if (fighter.Move != FightMove.None)
            {
                clip = Moves[(int)fighter.Move];
                tick -= fighter.MoveStarted;
            }
            else if (frame.Number < fighter.StunEnds) clip = Hit;
            else if (fighter.Position.Y > rules.StandingY) clip = fighter.VerticalSpeed > 0 ? Jump : Fall;
            else if (frame.GetPlayerInput(i)->FightLeft || frame.GetPlayerInput(i)->FightRight) clip = Run;

            if (clip != null && clip.length > 0)
                clip.SampleAnimation(sprite.gameObject, tick / (float)rules.TickRate % clip.length);
        }
    }

    private static Vector3 Position(DuelFighter fighter) =>
        new Vector3(fighter.Position.X.AsFloat, fighter.Position.Y.AsFloat, 0f);

    private void PresentHit(EventDuelHit hit)
    {
        if (hit.Game != QuantumRunner.Default?.Game) return;
        if (HitSound != null) audioSource.PlayOneShot(HitSound, HitVolume);
        if (HitEffect != null)
        {
            var effect = Instantiate(HitEffect, sprites[hit.Target].transform.position, Quaternion.identity);
            Destroy(effect, 3f);
        }
    }

    private void OnGUI()
    {
        var frame = QuantumRunner.Default?.Game?.Frames.Verified;
        if (frame == null || !frame.Global->DuelStarted) return;
        var fighters = frame.Global->DuelFighters;
        var rules = frame.RuntimeConfig.Duel;
        string status = frame.Global->DuelFinished ? $"P{frame.Global->DuelWinner + 1} wins" :
            rules.Countdown ? $"{Mathf.CeilToInt((frame.Global->DuelEnds - frame.Number) / (float)rules.TickRate)} s" : "";
        GUI.Box(new Rect(12, 12, 300, 80),
            $"{status}\nP1   HP {fighters[0].Health}   Ripp {fighters[0].Ripp}   Score {fighters[0].Score}" +
            $"\nP2   HP {fighters[1].Health}   Ripp {fighters[1].Ripp}   Score {fighters[1].Score}");
    }
}
