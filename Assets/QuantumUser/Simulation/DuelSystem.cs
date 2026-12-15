using System;
using Photon.Deterministic;

namespace Quantum
{
    public unsafe sealed class DuelSystem : SystemMainThread
    {
        public override void OnInit(Frame f)
        {
            var rules = f.RuntimeConfig.Duel;
            if (rules == null || rules.TickRate != f.SessionConfig.UpdateFPS ||
                rules.Attacks == null || rules.Attacks.Length != (int)FightMove.Punch + 1 ||
                rules.MaxHealth <= 0 || rules.Hurtbox.Radius <= 0 || rules.DurationTicks <= 0)
                throw new InvalidOperationException("Duel rules must be baked for the session tick rate.");
        }

        public override void Update(Frame f)
        {
            if (f.Global->DuelFinished)
                return;

            var rules = f.RuntimeConfig.Duel;
            var fighters = f.Global->DuelFighters;
            if (!f.Global->DuelStarted)
            {
                if (f.GetPlayerData(0) == null || f.GetPlayerData(1) == null)
                    return;

                fighters[0] = Spawn(rules, 0);
                fighters[1] = Spawn(rules, 1);
                f.Global->DuelStarted = true;
                f.Global->DuelEnds = f.Number + rules.DurationTicks;
            }

            DuelFighter first = fighters[0];
            DuelFighter second = fighters[1];
            if (rules.Countdown && f.Number >= f.Global->DuelEnds)
            {
                f.Global->DuelFinished = true;
                f.Global->DuelWinner = first.Score > second.Score ||
                    (first.Score == second.Score && rules.FirstWinsOnTie) ? 0 : 1;
                return;
            }

            Advance(f, 0, ref first, rules);
            Advance(f, 1, ref second, rules);
            SeparateGroundedBodies(f.Number, ref first, ref second, rules);

            // Both contacts use the same poses. A hit on this tick cannot erase a simultaneous hit.
            var firstHit = Contact(f.Number, first, second, rules);
            var secondHit = Contact(f.Number, second, first, rules);
            if (firstHit != null) ApplyHit(f, firstHit, ref first, ref second, 0);
            if (secondHit != null) ApplyHit(f, secondHit, ref second, ref first, 1);
            fighters[0] = first;
            fighters[1] = second;
        }

        private static DuelFighter Spawn(DuelRules rules, int slot)
        {
            int facing = slot == 0 ? 1 : -1;
            return new DuelFighter {
                Position = new FPVector2(-facing * rules.SpawnDistance, rules.StandingY),
                Facing = facing, Health = rules.MaxHealth, Ripp = rules.MaxRipp
            };
        }

        private static void Advance(Frame f, int slot, ref DuelFighter fighter, DuelRules rules)
        {
            if (fighter.Health == 0)
            {
                if (f.Number >= fighter.RespawnAt)
                {
                    int score = fighter.Score;
                    fighter = Spawn(rules, slot);
                    fighter.Score = score;
                }
                return;
            }

            var input = f.GetPlayerInput(slot);
            int direction = (input->FightRight.IsDown ? 1 : 0) - (input->FightLeft.IsDown ? 1 : 0);
            bool leftDash = DoubleTapped(input->FightLeft, f.Number, rules.DoubleTapTicks, ref fighter.LastLeftTap);
            bool rightDash = DoubleTapped(input->FightRight, f.Number, rules.DoubleTapTicks, ref fighter.LastRightTap);
            bool grounded = fighter.Position.Y == rules.StandingY && fighter.VerticalSpeed <= 0;
            if (fighter.Move != FightMove.None &&
                f.Number - fighter.MoveStarted >= rules.Attacks[(int)fighter.Move].DurationTicks)
                fighter.Move = FightMove.None;

            if (f.Number >= fighter.StunEnds)
            {
                var request = ReadAttack(input);
                if (request != FightMove.None)
                {
                    fighter.BufferedMove = request;
                    fighter.BufferEnds = f.Number + rules.BufferTicks;
                }

                if (fighter.Move == FightMove.None && f.Number >= fighter.DashEnds)
                {
                    if (direction != 0) fighter.Facing = direction;
                    if (grounded && input->FightJump.WasPressed) fighter.VerticalSpeed = rules.JumpSpeed;
                    if (grounded && (input->FightDash.WasPressed || leftDash || rightDash) && f.Number >= fighter.DashReady)
                    {
                        fighter.DashEnds = f.Number + rules.DashTicks;
                        fighter.DashReady = f.Number + rules.DashCooldownTicks;
                        fighter.VerticalSpeed = FPMath.Max(fighter.VerticalSpeed, rules.DashJumpSpeed);
                    }
                    else if (fighter.BufferedMove != FightMove.None && f.Number <= fighter.BufferEnds)
                        TryAttack(f, slot, ref fighter, grounded && fighter.VerticalSpeed <= 0, rules);
                }
            }

            FP speed = 0;
            if (f.Number < fighter.KnockbackEnds) speed = fighter.KnockbackSpeed;
            else if (f.Number < fighter.DashEnds) speed = fighter.Facing * rules.DashSpeed;
            else if (fighter.Move == FightMove.None && f.Number >= fighter.StunEnds) speed = direction * rules.MoveSpeed;

            fighter.Position.X = FPMath.Clamp(fighter.Position.X + speed * f.DeltaTime, -rules.HalfWidth, rules.HalfWidth);
            fighter.VerticalSpeed -= (fighter.VerticalSpeed > 0 ? rules.RiseGravity : rules.FallGravity) * f.DeltaTime;
            fighter.Position.Y += fighter.VerticalSpeed * f.DeltaTime;
            if (fighter.Position.Y <= rules.StandingY)
            {
                fighter.Position.Y = rules.StandingY;
                fighter.VerticalSpeed = 0;
            }
        }

        private static FightMove ReadAttack(Input* input)
        {
            if (input->FightDownLight.WasPressed) return FightMove.DownLight;
            if (input->FightPunch.WasPressed) return FightMove.Punch;
            if (input->FightLight.WasPressed) return FightMove.Light;
            return input->FightHeavy.WasPressed ? FightMove.Heavy : FightMove.None;
        }

        private static bool DoubleTapped(Button button, int tick, int window, ref int previous)
        {
            if (!button.WasPressed) return false;
            bool matched = previous > 0 && tick - previous <= window;
            previous = tick;
            return matched;
        }

        private static void SeparateGroundedBodies(int tick, ref DuelFighter first, ref DuelFighter second, DuelRules rules)
        {
            if (first.Health == 0 || second.Health == 0 || tick < first.DashEnds || tick < second.DashEnds ||
                first.Position.Y > rules.StandingY || second.Position.Y > rules.StandingY)
                return;

            var shape = rules.Hurtbox;
            FP distance = second.Position.X + second.Facing * shape.Center.X
                        - first.Position.X - first.Facing * shape.Center.X;
            FP overlap = 2 * shape.Radius - FPMath.Abs(distance);
            if (overlap <= 0) return;

            int sign = distance >= 0 ? 1 : -1;
            FP firstLimit = rules.HalfWidth + sign * first.Position.X;
            FP secondLimit = rules.HalfWidth - sign * second.Position.X;
            FP firstPush = FPMath.Min(firstLimit, FPMath.Max(overlap / 2, overlap - secondLimit));
            first.Position.X -= sign * firstPush;
            second.Position.X += sign * FPMath.Min(secondLimit, overlap - firstPush);
        }

        private static void TryAttack(Frame frame, int slot, ref DuelFighter fighter, bool grounded, DuelRules rules)
        {
            int tick = frame.Number;
            var move = fighter.BufferedMove;
            if (!grounded && move == FightMove.Light) move = FightMove.AirLight;
            if (!grounded && move == FightMove.Heavy) move = FightMove.AirHeavy;
            int index = (int)move;
            var attack = rules.Attacks[index];
            if (attack == null || attack.Samples == null || attack.Samples.Length == 0 ||
                tick < fighter.ReadyAt[index] || fighter.Ripp < attack.Cost)
                return;

            fighter.Move = move;
            fighter.MoveStarted = tick;
            fighter.ReadyAt[index] = tick + attack.CooldownTicks;
            fighter.Ripp -= attack.Cost;
            fighter.HitRegistered = false;
            fighter.BufferedMove = FightMove.None;
            frame.Events.DuelAttackStarted(slot, move);
        }

        private static DuelAttack Contact(int tick, DuelFighter owner, DuelFighter target, DuelRules rules)
        {
            if (owner.Move == FightMove.None || owner.HitRegistered || target.Health == 0)
                return null;

            var attack = rules.Attacks[(int)owner.Move];
            int sample = tick - owner.MoveStarted - attack.FirstActiveTick;
            if (sample < 0 || sample >= attack.Samples.Length) return null;
            var shape = attack.Samples[sample];
            return shape.Overlaps(owner, rules.Hurtbox, target) ? attack : null;
        }

        private static void ApplyHit(Frame f, DuelAttack attack, ref DuelFighter owner, ref DuelFighter target, int slot)
        {
            var rules = f.RuntimeConfig.Duel;
            owner.HitRegistered = true;
            owner.Score = Math.Max(0, owner.Score + attack.Score);
            owner.Ripp = Math.Min(rules.MaxRipp, owner.Ripp + attack.Reward);
            target.Health = Math.Max(0, target.Health - attack.Damage);
            target.Ripp = Math.Max(0, target.Ripp - attack.RippDamage);
            target.Move = FightMove.None;
            target.BufferedMove = FightMove.None;
            target.DashEnds = f.Number;
            target.StunEnds = f.Number + attack.StunTicks;
            target.KnockbackEnds = f.Number + attack.KnockbackTicks;
            target.KnockbackSpeed = owner.Facing * attack.PushSpeed;
            if (target.Health == 0) target.RespawnAt = f.Number + rules.RespawnTicks;
            f.Events.DuelHit(slot, 1 - slot);
        }
    }
}
