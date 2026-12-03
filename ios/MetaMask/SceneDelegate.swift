// LOCAL-DUO: UIScene life cycle (iOS 27 SDK). Expo forwards scene events to AppDelegate overrides.
import UIKit
internal import Expo

@objc(SceneDelegate)
class SceneDelegate: ExpoAppSceneDelegate {
  override var initialProperties: [AnyHashable: Any]? {
    let foxCode = (Bundle.main.object(forInfoDictionaryKey: "fox_code") as? String) ?? "debug"
    return ["foxCode": foxCode]
  }
}
