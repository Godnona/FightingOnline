using System;
using System.Linq;
using Photon.Deterministic;
using Quantum;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Object = UnityEngine.Object;

// Bake the authored clip poses into the runner's shared configuration.
// Source colliders and animation events are never queried by the simulation.
public static class DuelSceneBaker
{
    public const string ScenePath = "Assets/QuantumUser/Scenes/QuantumGameScene.unity";
    private const string SourcePath = "Assets/Scenes/MapGridwars.unity";

    [MenuItem("Tools/Quantum/Bake Xandros duel")]
    public static void Bake()
    {
        var scene = SceneManager.GetActiveScene();
        if (scene.path != ScenePath)
            throw new InvalidOperationException("Open QuantumGameScene before baking the duel.");

        var source = EditorSceneManager.OpenPreviewScene(SourcePath);
        try
        {
            var roots = source.GetRootGameObjects();
            var actor = roots.SelectMany(r => r.GetComponentsInChildren<PlayerFightingController>(true)).Single();
            var match = roots.SelectMany(r => r.GetComponentsInChildren<MatchManager>(true)).Single();
            var runner = Object.FindFirstObjectByType<QuantumRunnerLocalDebug>();
            var input = scene.GetRootGameObjects().Single(r => r.name == "QuantumDebugInput" || r.name == "Duel presentation");
            var view = input.GetComponent<QuantumDuelView>() ?? input.AddComponent<QuantumDuelView>();
            var debug = input.GetComponent<QuantumDebugInput>();
            if (debug != null) Object.DestroyImmediate(debug);
            input.name = "Duel presentation";

            int rate = QuantumDeterministicSessionConfigAsset.DefaultConfig.UpdateFPS;
            runner.RuntimeConfig.Duel = BakeRules(actor, match, rate, view);
            runner.RuntimeConfig.EnableDuel = true;
            runner.LocalPlayers = new[] { new RuntimePlayer(), new RuntimePlayer() };
            runner.MaxPlayerCount = 2;
            var camera = scene.GetRootGameObjects().Select(r => r.GetComponent<Camera>()).First(c => c != null);
            camera.orthographic = true;
            camera.orthographicSize = 10;
            camera.transform.position = new Vector3(0, 7, -10);
            EditorSceneManager.MarkSceneDirty(scene);
            EditorSceneManager.SaveScene(scene);
        }
        finally { EditorSceneManager.ClosePreviewScene(source); }
    }

    public static void BakeBatch()
    {
        EditorSceneManager.OpenScene(ScenePath);
        Bake();
    }

    private static DuelRules BakeRules(PlayerFightingController actor, MatchManager match, int rate, QuantumDuelView view)
    {
        var movement = new SerializedObject(actor.GetComponent<PlayerMovement>());
        var stats = actor.GetComponent<StatsController>();
        var scale = Mathf.Abs(actor.transform.lossyScale.x);
        var collider = actor.GetComponent<CapsuleCollider>();
        var matchFields = new SerializedObject(match);
        var rules = new DuelRules {
            TickRate = rate, DurationTicks = Ticks(match.matchDuration, rate),
            Countdown = matchFields.FindProperty("isMatchCountdown").boolValue,
            FirstWinsOnTie = matchFields.FindProperty("playerWinsOnTie").boolValue,
            MaxHealth = stats.MaxHealth, MaxRipp = stats.MaxRipp,
            MoveSpeed = Speed("moveSpeed"), DashSpeed = Speed("dashSpeed"),
            DashJumpSpeed = Speed("dashJumpForce"), JumpSpeed = Speed("jumpForce"),
            RiseGravity = Speed("lowJumpMultiplier") * Fixed(-Physics.gravity.y),
            FallGravity = Speed("fallMultiplier") * Fixed(-Physics.gravity.y),
            DashTicks = Ticks(Float(movement, "dashDuration"), rate),
            DashCooldownTicks = Ticks(Float(movement, "dashCooldown"), rate),
            DoubleTapTicks = Ticks(Float(new SerializedObject(actor.GetComponent<PlayerInputController>()), "doubleTapDashWindow"), rate),
            BufferTicks = Ticks(Float(new SerializedObject(actor.GetComponent<PlayerInputController>()), "attackBufferTime"), rate),
            RespawnTicks = Ticks(Float(new SerializedObject(actor.GetComponent<PlayerHurtBoxCollider>()), "deathFlightDuration"), rate),
            Hurtbox = Capsule(collider, actor.transform),
            // Flat test arena in QuantumGameScene, in unscaled Xandros units.
            HalfWidth = 12, SpawnDistance = 4, Attacks = new DuelAttack[(int)FightMove.Punch + 1]
        };

        var clips = actor.GetComponent<Animator>().runtimeAnimatorController.animationClips;
        AnimationClip Clip(string name) => clips.First(c => c.name == name);
        view.Idle = Clip("Idle");
        view.Run = Clip("Run");
        view.Jump = Clip("Jump");
        view.Fall = Clip("MidAirFall");
        view.Hit = Clip("GetHit");
        view.Moves = new AnimationClip[rules.Attacks.Length];
        view.AttackSounds = new AudioClip[rules.Attacks.Length];
        view.AttackVolumes = new float[rules.Attacks.Length];
        string[] names = { "", "AttackLight", "AttackHeavy", "AttackLightAir", "AttackHeavyAir", "Armed Wide Swing", "AttackPunch" };
        var attacks = new SerializedObject(actor).FindProperty("attacks");
        for (int i = 0; i < attacks.arraySize; ++i)
        {
            var data = attacks.GetArrayElementAtIndex(i);
            int index = data.FindPropertyRelative("attackType").intValue;
            if (index < 1 || index >= names.Length) continue;
            var clip = Clip(names[index]);
            var box = (HitBoxController)data.FindPropertyRelative("hitBox").objectReferenceValue;
            view.Moves[index] = clip;
            rules.Attacks[index] = BakeAttack(actor, box, data, clip, rate, scale);
        }

        var sounds = new SerializedObject(actor.GetComponent<SoundController>()).FindProperty("sounds");
        for (int i = 0; i < sounds.arraySize; ++i)
        {
            var sound = sounds.GetArrayElementAtIndex(i);
            var name = sound.FindPropertyRelative("soundName").stringValue;
            var audio = (AudioClip)sound.FindPropertyRelative("clip").objectReferenceValue;
            float volume = sound.FindPropertyRelative("volume").floatValue;
            if (name == "GetHit") { view.HitSound = audio; view.HitVolume = volume; }
            for (int move = 1; move < view.Moves.Length; move++)
            {
                if (!view.Moves[move].events.Any(e => e.time == 0 && e.functionName == "PlaySound" && e.stringParameter == name))
                    continue;
                view.AttackSounds[move] = audio;
                view.AttackVolumes[move] = volume;
            }
        }
        view.HitEffect = (GameObject)new SerializedObject(actor.GetComponent<PlayerHurtBoxCollider>())
            .FindProperty("knockbackVfxPrefab").objectReferenceValue;
        return rules;

        FP Speed(string name) => Fixed(Float(movement, name) / scale);
    }

    private static DuelAttack BakeAttack(PlayerFightingController actor, HitBoxController box, SerializedProperty data,
        AnimationClip clip, int rate, float actorScale)
    {
        float finish = clip.events.First(e => e.functionName == "FinishAttack").time;
        var fields = new SerializedObject(box);
        int cost = data.FindPropertyRelative("rippCost").intValue;
        var attack = new DuelAttack {
            DurationTicks = Ticks(finish, rate),
            CooldownTicks = Ticks(data.FindPropertyRelative("cooldown").floatValue, rate),
            Cost = cost > 0 ? cost : box.RippCost, Damage = box.Damage, RippDamage = box.RippDamage,
            Reward = fields.FindProperty("rippReward").intValue, Score = fields.FindProperty("scoreOverride").intValue,
            StunTicks = Ticks(box.DizzyDuration, rate), KnockbackTicks = Ticks(box.KnockbackDuration, rate),
            PushSpeed = Fixed(box.KnockbackForce / actorScale)
        };
        // Each clip starts from its own copy of the scene pose.
        var samples = new DuelCapsule[attack.DurationTicks];
        var copy = Object.Instantiate(actor.gameObject);
        try
        {
            var path = AnimationUtility.CalculateTransformPath(box.transform, actor.transform);
            var shape = copy.transform.Find(path).GetComponent<Collider>();
            for (int tick = 0; tick < samples.Length; ++tick)
            {
                clip.SampleAnimation(copy, tick / (float)rate);
                if (shape.gameObject.activeSelf && shape.enabled)
                    samples[tick] = Capsule(shape, copy.transform);
            }
        }
        finally { Object.DestroyImmediate(copy); }
        attack.FirstActiveTick = Array.FindIndex(samples, s => s.Radius > 0);
        if (attack.FirstActiveTick < 0)
            throw new InvalidOperationException($"No active hitbox in {clip.name} at {box.name}.");
        int last = Array.FindLastIndex(samples, s => s.Radius > 0);
        attack.Samples = new DuelCapsule[last - attack.FirstActiveTick + 1];
        Array.Copy(samples, attack.FirstActiveTick, attack.Samples, 0, attack.Samples.Length);
        return attack;
    }

    private static DuelCapsule Capsule(Collider shape, Transform root)
    {
        float radius, height;
        Vector3 center;
        if (shape is SphereCollider sphere)
        {
            radius = sphere.radius;
            height = 0;
            center = sphere.center;
        }
        else if (shape is CapsuleCollider capsule && capsule.direction == 1)
        {
            radius = capsule.radius;
            height = capsule.height;
            center = capsule.center;
        }
        else throw new InvalidOperationException("Expected a sphere or vertical capsule at " + shape.name);

        var local = root.InverseTransformPoint(shape.transform.TransformPoint(center));
        var scale = shape.transform.lossyScale / Mathf.Abs(root.lossyScale.x);
        float radialScale = Mathf.Max(Mathf.Abs(scale.x), Mathf.Abs(scale.z));
        if (shape is SphereCollider) radialScale = Mathf.Max(radialScale, Mathf.Abs(scale.y));
        radius *= radialScale;
        return new DuelCapsule {
            Center = new FPVector2(Fixed(local.x), Fixed(local.y)), Radius = Fixed(radius),
            HalfSegment = Fixed(Mathf.Max(0, height * Mathf.Abs(scale.y) / 2 - radius))
        };
    }

    private static int Ticks(float seconds, int rate) => Mathf.CeilToInt(seconds * rate);
    private static FP Fixed(float value) => FP.FromFloat_UNSAFE(value);
    private static float Float(SerializedObject owner, string name) => owner.FindProperty(name).floatValue;
}
