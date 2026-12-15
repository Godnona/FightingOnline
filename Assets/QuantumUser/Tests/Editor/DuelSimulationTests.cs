#if UNITY_EDITOR
using System.Collections;
using NUnit.Framework;
using Assert = NUnit.Framework.Assert;
using Photon.Deterministic;
using Quantum;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.TestTools;

public class DuelSimulationTests
{
    [UnityTest]
    public IEnumerator SameInputsProduceSameHitsAndTimeout()
    {
        EditorSceneManager.LoadSceneInPlayMode("Assets/QuantumUser/Scenes/QuantumGameScene.unity",
            new LoadSceneParameters(LoadSceneMode.Single));
        yield return null;
        var debug = Object.FindFirstObjectByType<QuantumRunnerLocalDebug>();
        // Start both trials at the same frame and drive the runner without rendering.
        QuantumRunner.Default?.Shutdown();
        var checkpoint = new Checkpoint();
        var first = Run(debug, checkpoint, false);
        var second = Run(debug, checkpoint, false);
        Assert.That(second, Is.EqualTo(first));
        var resumed = Run(debug, checkpoint, true);
        Assert.That(resumed, Is.EqualTo(first), "Restoring during attack startup must preserve the final frame.");
        Debug.Log($"Duel verification passed: restored tick {checkpoint.Tick}, final checksum {resumed}.");
    }

    private sealed class Checkpoint
    {
        public int Tick;
        public int Start;
        public byte[] Bytes;
    }

    private static unsafe ulong Run(QuantumRunnerLocalDebug debug, Checkpoint checkpoint, bool restore)
    {
        if (restore)
        {
            Assert.IsNotNull(checkpoint.Bytes);
            debug.StartWithFrame(checkpoint.Tick, checkpoint.Bytes);
        }
        else debug.StartWithFrame();
        var runner = QuantumRunner.Default;
        Assert.IsNotNull(runner);
        int start = restore ? checkpoint.Start : -1;
        int hitCount = 0;
        using var input = QuantumCallback.SubscribeManual((CallbackPollInput poll) => {
            int age = start < 0 ? -1 : poll.Frame - start;
            bool approach = age >= 0 && age < 14;
            poll.SetInput(new Quantum.Input {
                FightRight = approach && poll.PlayerSlot == 0,
                FightLeft = approach && poll.PlayerSlot == 1,
                FightLight = age == 16
            }, DeterministicInputFlags.Repeatable);
        });
        using var hits = QuantumEvent.SubscribeManual((EventDuelHit hit) => hitCount++);
        try
        {
            Frame frame = null;
            for (int step = 0; step < 4000; step++)
            {
                runner.Service(1.0 / 60);
                frame = runner.Game.Frames.Verified;
                if (frame == null || !frame.Global->DuelStarted) continue;
                if (start < 0) start = frame.Number;
                if (!restore && checkpoint.Bytes == null && frame.Global->DuelFighters[0].Move == FightMove.Light)
                {
                    checkpoint.Tick = frame.Number;
                    checkpoint.Start = start;
                    checkpoint.Bytes = frame.Serialize(DeterministicFrameSerializeMode.Serialize);
                }
                if (frame.Global->DuelFinished) break;
            }
            Assert.IsNotNull(frame);
            Assert.IsTrue(frame.Global->DuelFinished);
            Assert.AreEqual(0, frame.Global->DuelWinner);
            Assert.AreEqual(2, hitCount, "Each attack should produce one confirmed hit.");
            for (int i = 0; i < 2; ++i)
            {
                var fighter = frame.Global->DuelFighters[i];
                Assert.AreEqual(95, fighter.Health);
                Assert.AreEqual(2, fighter.Score);
            }
            return frame.CalculateChecksum();
        }
        finally { runner.Shutdown(); }
    }
}
#endif
