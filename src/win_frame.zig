//! Windows: the title bar in the page's own colours.
//!
//! The app keeps the system title bar on Windows, and the SDK paints it
//! light or dark by the OS setting, whatever the app's theme is. The page
//! names its colours (`studio.windowTheme`, bridge_window.zig) and DWM draws
//! the caption with them, so the bar and the page read as one surface.
//!
//! Windows 10 knows only the dark-mode attribute; the colours need Windows
//! 11 and are refused, harmlessly, before it. On every other platform
//! `paint` does nothing and returns false.

const std = @import("std");
const builtin = @import("builtin");
const win_close = @import("win_close.zig");

const is_windows = builtin.os.tag == .windows;

const win = if (is_windows) struct {
    const W = std.os.windows;
    const SetAttribute = *const fn (?*anyopaque, u32, *const anyopaque, u32) callconv(.winapi) i32;
    extern "kernel32" fn LoadLibraryW(name: [*:0]const u16) callconv(.winapi) ?*anyopaque;
    extern "kernel32" fn GetProcAddress(module: *anyopaque, name: [*:0]const u8) callconv(.winapi) ?*anyopaque;
} else struct {};

const dark_mode_attribute: u32 = 20;
const caption_attribute: u32 = 35;
const text_attribute: u32 = 36;
/// DWMWA_COLOR_DEFAULT: the system's own colour again.
pub const system_color: u32 = 0xFFFFFFFF;

/// "#RRGGBB" as a COLORREF (0x00BBGGRR); null for anything else.
pub fn colorRef(hex: []const u8) ?u32 {
    if (hex.len != 7 or hex[0] != '#') return null;
    for (hex[1..]) |c| if (!std.ascii.isHex(c)) return null;
    const rgb = std.fmt.parseInt(u32, hex[1..], 16) catch return null;
    return ((rgb & 0xFF) << 16) | (rgb & 0xFF00) | (rgb >> 16);
}

/// Paint the title bar. UI thread only. True when DWM took the dark-mode
/// attribute (the colours are best effort).
pub fn paint(dark: bool, caption: u32, text: u32) bool {
    if (comptime !is_windows) return false;
    const hwnd = win_close.hostWindow() orelse return false;
    const dwm = win.LoadLibraryW(std.unicode.utf8ToUtf16LeStringLiteral("dwmapi.dll")) orelse return false;
    const address = win.GetProcAddress(dwm, "DwmSetWindowAttribute") orelse return false;
    const set: win.SetAttribute = @ptrCast(@alignCast(address));
    const on: i32 = @intFromBool(dark);
    const taken = set(hwnd, dark_mode_attribute, &on, @sizeOf(i32)) >= 0;
    _ = set(hwnd, caption_attribute, &caption, @sizeOf(u32));
    _ = set(hwnd, text_attribute, &text, @sizeOf(u32));
    return taken;
}

test "a page colour becomes a COLORREF; anything else is refused" {
    try std.testing.expectEqual(@as(?u32, 0x00EAEEEC), colorRef("#ECEEEA"));
    try std.testing.expectEqual(@as(?u32, 0x00131410), colorRef("#101413"));
    for ([_][]const u8{ "", "#FFF", "ECEEEA0", "#GGGGGG", "#+12345", "rgb(1,2,3)" }) |bad| try std.testing.expect(colorRef(bad) == null);
}

test "painting the title bar is a no-op away from Windows" {
    if (is_windows) return error.SkipZigTest;
    try std.testing.expect(!paint(true, 0, 0));
}
