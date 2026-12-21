using System.ComponentModel;
using NewLife.Configuration;
using XCode.Configuration;

namespace NewLife.Cube;

/// <summary>TDesign skin settings</summary>
/// <remarks>Source text is English; translations live in Locales/*.yml and are resolved per request language.</remarks>
[DisplayName("TDesign skin settings")]
[Description("TDesign skin specific settings, stored in the parameter dictionary")]
[Config("TDesign")]
public class TDesignSetting : Config<TDesignSetting>
{
    /// <summary>Point to the parameter dictionary table</summary>
    static TDesignSetting() => Provider = new DbConfigProvider { UserId = 0, Category = "TDesign" };

    /// <summary>Default theme. light - light mode; dark - dark mode; system - follow the browser preference</summary>
    [Description("Default theme. light - light mode; dark - dark mode; system - follow the browser preference")]
    [Category("Appearance")]
    public String DefaultTheme { get; set; } = "system";
}
