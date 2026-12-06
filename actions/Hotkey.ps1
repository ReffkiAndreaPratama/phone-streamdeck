# Keyboard shortcuts & text typing via Windows SendInput

$script:KeyMap = @{
    'ctrl' = 0x11; 'control' = 0x11
    'shift' = 0x10
    'alt' = 0x12
    'win' = 0x5B; 'windows' = 0x5B; 'super' = 0x5B
    'enter' = 0x0D; 'return' = 0x0D
    'tab' = 0x09
    'esc' = 0x1B; 'escape' = 0x1B
    'space' = 0x20
    'backspace' = 0x08
    'delete' = 0x2E; 'del' = 0x2E
    'insert' = 0x2D
    'up' = 0x26; 'down' = 0x28; 'left' = 0x25; 'right' = 0x27
    'home' = 0x24; 'end' = 0x23
    'pageup' = 0x21; 'pagedown' = 0x22
    'printscreen' = 0x2C; 'prtsc' = 0x2C
    'capslock' = 0x14
    'playpause' = 0xB3; 'play' = 0xB3; 'mediaplaypause' = 0xB3
    'nexttrack' = 0xB0; 'prevtrack' = 0xB1; 'stopmedia' = 0xB2
    'volumemute' = 0xAD; 'mute' = 0xAD
    'volumedown' = 0xAE; 'voldown' = 0xAE
    'volumeup' = 0xAF; 'volup' = 0xAF
    'plus' = 0xBB; 'minus' = 0xBD; 'comma' = 0xBC; 'period' = 0xBE
    'semicolon' = 0xBA; 'quote' = 0xDE
    '[' = 0xDB; ']' = 0xDD; '\' = 0xDC; '`' = 0xC0
    '/' = 0xBF; '-' = 0xBD; '=' = 0xBB; ',' = 0xBC; '.' = 0xBE; ';' = 0xBA; "'" = 0xDE
}

$script:KeySenderCode = @'
using System;
using System.Runtime.InteropServices;

public static class KeySender
{
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }

    [StructLayout(LayoutKind.Sequential)]
    struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }

    [StructLayout(LayoutKind.Sequential)]
    struct HARDWAREINPUT { public uint uMsg; public ushort wParamL; public ushort wParamH; }

    [StructLayout(LayoutKind.Explicit)]
    struct INPUTUNION
    {
        [FieldOffset(0)] public MOUSEINPUT mi;
        [FieldOffset(0)] public KEYBDINPUT ki;
        [FieldOffset(0)] public HARDWAREINPUT hi;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct INPUT { public uint type; public INPUTUNION u; }

    [DllImport("user32.dll", SetLastError = true)]
    static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

    const uint INPUT_KEYBOARD = 1;
    const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
    const uint KEYEVENTF_KEYUP = 0x0002;
    const uint KEYEVENTF_UNICODE = 0x0004;

    static uint ExtendedFlag(ushort vk)
    {
        switch (vk)
        {
            case 0x21: case 0x22: case 0x23: case 0x24: case 0x25: case 0x26: case 0x27: case 0x28:
            case 0x2C: case 0x2D: case 0x2E:
            case 0x5B: case 0x5C: case 0x5D: case 0x6F: case 0x90:
            case 0xA3: case 0xA5:
            case 0xAD: case 0xAE: case 0xAF: case 0xB0: case 0xB1: case 0xB2: case 0xB3:
                return KEYEVENTF_EXTENDEDKEY;
            default:
                return 0;
        }
    }

    static void SendKey(ushort vk, ushort scan, uint flags)
    {
        INPUT input = new INPUT();
        input.type = INPUT_KEYBOARD;
        input.u.ki.wVk = vk;
        input.u.ki.wScan = scan;
        input.u.ki.dwFlags = flags;
        INPUT[] inputs = new INPUT[] { input };
        SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
    }

    public static void KeyDown(ushort vk) { SendKey(vk, 0, ExtendedFlag(vk)); }
    public static void KeyUp(ushort vk) { SendKey(vk, 0, ExtendedFlag(vk) | KEYEVENTF_KEYUP); }

    public static void SendCombo(ushort[] keys)
    {
        foreach (ushort k in keys) KeyDown(k);
        for (int i = keys.Length - 1; i >= 0; i--) KeyUp(keys[i]);
    }

    public static void SendUnicode(string text)
    {
        foreach (char c in text)
        {
            SendKey(0, c, KEYEVENTF_UNICODE);
            SendKey(0, c, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP);
        }
    }
}
'@

if (-not ('KeySender' -as [type])) {
    Add-Type -TypeDefinition $script:KeySenderCode
}

function Get-VirtualKeyCode {
    param([string]$Name)
    $n = $Name.Trim().ToLowerInvariant()
    if (-not $n) { throw 'Nama tombol kosong' }
    if ($script:KeyMap.ContainsKey($n)) { return [int]$script:KeyMap[$n] }
    if ($n -match '^f([1-9]|1[0-9]|2[0-4])$') { return (0x70 + [int]$Matches[1] - 1) }
    if ($n.Length -eq 1) {
        $c = [char]::ToUpperInvariant($n[0])
        if (($c -ge 'A' -and $c -le 'Z') -or ($c -ge '0' -and $c -le '9')) { return [int]$c }
    }
    throw "Tombol tidak dikenal: '$Name'"
}

function ConvertTo-VkList {
    param([string]$Keys)
    $list = [System.Collections.Generic.List[int]]::new()
    foreach ($part in $Keys.Split('+')) {
        if ($part.Trim()) { $list.Add((Get-VirtualKeyCode $part)) }
    }
    if ($list.Count -eq 0) { throw 'Shortcut kosong' }
    return $list.ToArray()
}

function Send-Hotkey {
    param([string]$Keys, [string]$FocusWindow)
    if ($FocusWindow) { Focus-Window -Title $FocusWindow }
    $vks = ConvertTo-VkList -Keys $Keys
    [KeySender]::SendCombo([System.UInt16[]]$vks)
}

function Send-TextAction {
    param([string]$Text, [string]$FocusWindow)
    if ($FocusWindow) { Focus-Window -Title $FocusWindow }
    if ($Text) { [KeySender]::SendUnicode($Text) }
}
