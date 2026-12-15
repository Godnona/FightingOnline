using System;
using UnityEngine;
using Keys = UnityEngine.Input;

// A press between two Quantum polls belongs to the next input tick.
internal sealed class DuelKeyboard
{
    [Flags]
    private enum Buttons { Left = 1, Right = 2, Jump = 4, Dash = 8, Light = 16, Heavy = 32, DownLight = 64, Punch = 128 }

    private readonly bool first;
    private Buttons held, pressed;
    private int sampledFrame = -1;

    public DuelKeyboard(bool firstPlayer) => first = firstPlayer;

    public void Sample()
    {
        if (sampledFrame == Time.frameCount) return;
        sampledFrame = Time.frameCount;
        held = 0;
        Read(Buttons.Left, first ? KeyCode.A : KeyCode.LeftArrow);
        Read(Buttons.Right, first ? KeyCode.D : KeyCode.RightArrow);
        Read(Buttons.Jump, first ? KeyCode.Space : KeyCode.UpArrow);
        Read(Buttons.Dash, first ? KeyCode.LeftShift : KeyCode.RightShift);
        Read(Buttons.Heavy, first ? KeyCode.Comma : KeyCode.Keypad2);
        Read(Buttons.Punch, first ? KeyCode.J : KeyCode.Keypad3);
        bool down = Keys.GetKey(first ? KeyCode.S : KeyCode.DownArrow);
        Read(down ? Buttons.DownLight : Buttons.Light, first ? KeyCode.M : KeyCode.Keypad1);
    }

    private void Read(Buttons button, KeyCode key)
    {
        if (Keys.GetKey(key)) held |= button;
        if (Keys.GetKeyDown(key)) pressed |= button;
    }

    public Quantum.Input Consume()
    {
        Sample();
        Buttons buttons = held | pressed;
        pressed = 0;
        return new Quantum.Input {
            FightLeft = Has(Buttons.Left), FightRight = Has(Buttons.Right),
            FightJump = Has(Buttons.Jump), FightDash = Has(Buttons.Dash),
            FightLight = Has(Buttons.Light), FightHeavy = Has(Buttons.Heavy),
            FightDownLight = Has(Buttons.DownLight), FightPunch = Has(Buttons.Punch)
        };

        bool Has(Buttons button) => (buttons & button) != 0;
    }
}
