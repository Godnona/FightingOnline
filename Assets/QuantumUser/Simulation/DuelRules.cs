using System;
using Photon.Deterministic;

namespace Quantum
{
    // Coordinates are in fighter-local units. Capsule centres are relative to the fighter pivot.
    [Serializable]
    public struct DuelCapsule
    {
        public FPVector2 Center;
        public FP Radius;
        public FP HalfSegment;

        public bool Overlaps(DuelFighter owner, DuelCapsule other, DuelFighter target)
        {
            FP dx = owner.Position.X + owner.Facing * Center.X
                  - target.Position.X - target.Facing * other.Center.X;
            FP dy = FPMath.Abs(owner.Position.Y + Center.Y - target.Position.Y - other.Center.Y);
            dy = FPMath.Max(0, dy - HalfSegment - other.HalfSegment);
            FP radius = Radius + other.Radius;
            return Radius > 0 && dx * dx + dy * dy <= radius * radius;
        }
    }

    [Serializable]
    public class DuelAttack
    {
        public int DurationTicks;
        public int FirstActiveTick;
        public DuelCapsule[] Samples;
        public int CooldownTicks;
        public int Cost;
        public int Damage;
        public int Score;
        public int Reward;
        public int RippDamage;
        public int StunTicks;
        public int KnockbackTicks;
        public FP PushSpeed;
    }

    [Serializable]
    public class DuelRules
    {
        public int TickRate;
        public int DurationTicks;
        public bool Countdown;
        public bool FirstWinsOnTie;
        public int MaxHealth;
        public int MaxRipp;
        public FP MoveSpeed;
        public FP JumpSpeed;
        public FP RiseGravity;
        public FP FallGravity;
        public FP DashSpeed;
        public FP DashJumpSpeed;
        public int DashTicks;
        public int DashCooldownTicks;
        public int DoubleTapTicks;
        public int BufferTicks;
        public int RespawnTicks;
        public FP HalfWidth;
        public FP SpawnDistance;
        public DuelCapsule Hurtbox;
        public DuelAttack[] Attacks;

        public FP StandingY => Hurtbox.HalfSegment + Hurtbox.Radius - Hurtbox.Center.Y;
    }
}
