#import <UIKit/UIKit.h>

#import <React/RCTCustomPullToRefreshViewProtocol.h>
#import <React/RCTViewComponentView.h>

NS_ASSUME_NONNULL_BEGIN

/**
 * Custom Fabric pull-to-refresh component that mounts its React child
 * (the Fox Rive indicator) directly inside the parent UIScrollView's coordinate
 * space and manages contentInset.top via KVO so native rubber-band bounce is
 * preserved with zero double-bounce or retraction desync.
 */
@interface RCTFoxRefreshControlComponentView : RCTViewComponentView <RCTCustomPullToRefreshViewProtocol>

@end

#ifdef __cplusplus
extern "C" {
#endif
void RCTRegisterFoxRefreshControlComponentView(void);
#ifdef __cplusplus
}
#endif

NS_ASSUME_NONNULL_END
