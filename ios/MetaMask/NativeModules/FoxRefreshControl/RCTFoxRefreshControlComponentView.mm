#import "RCTFoxRefreshControlComponentView.h"

#import <react/renderer/components/MetaMaskSpecs/ComponentDescriptors.h>
#import <react/renderer/components/MetaMaskSpecs/EventEmitters.h>
#import <react/renderer/components/MetaMaskSpecs/Props.h>
#import <react/renderer/components/MetaMaskSpecs/RCTComponentViewHelpers.h>

#import <React/RCTComponentViewFactory.h>
#import <React/RCTScrollViewComponentView.h>

using namespace facebook::react;

static void *kFoxRefreshContentOffsetContext = &kFoxRefreshContentOffsetContext;
static void *kFoxRefreshContentInsetContext = &kFoxRefreshContentInsetContext;
static void *kFoxRefreshPanStateContext = &kFoxRefreshPanStateContext;

static const CGFloat kFoxMinVisibleOverscroll = 16.0;
static const CGFloat kFoxImmediateRevealOverscroll = 36.0;
static const NSTimeInterval kFoxRevealDelaySeconds = 0.08;
static const NSTimeInterval kFoxRevealFadeDuration = 0.12;

@interface RCTFoxRefreshControlComponentView () <RCTFoxRefreshControlViewProtocol>
@end

@implementation RCTFoxRefreshControlComponentView {
  UIView *_headerContainer;
  RCTScrollViewComponentView *__weak _scrollViewComponentView;
  UIScrollView *__weak _observedScrollView;
  BOOL _isObserving;
  BOOL _recycled;

  BOOL _enabled;
  CGFloat _pullThreshold;
  CGFloat _holdHeight;
  CGFloat _indicatorTopInset;

  BOOL _isPulling;
  BOOL _thresholdReached;
  BOOL _isRefreshing;
  BOOL _isRetracting;
  BOOL _pendingEndRefreshing;
  BOOL _isUpdatingInset;
  BOOL _revealArmed;
  BOOL _revealScheduled;
  CGFloat _appliedHoldInset;
  CGFloat _expectedTopInset;
  NSUInteger _retractGeneration;
  NSInteger _lastEmittedProgress;
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    // Placeholder node inside RCTScrollViewComponentView; the visible indicator
    // is hosted inside _headerContainer directly on the UIScrollView.
    self.hidden = YES;
    _props = FoxRefreshControlShadowNode::defaultSharedProps();
    _recycled = NO;
    _enabled = YES;
    _pullThreshold = 80.0;
    _holdHeight = 80.0;
    _indicatorTopInset = 0.0;
    _lastEmittedProgress = -1;

    _headerContainer = [[UIView alloc] initWithFrame:CGRectZero];
    _headerContainer.backgroundColor = UIColor.clearColor;
    _headerContainer.userInteractionEnabled = NO;
    _headerContainer.clipsToBounds = YES;
    _headerContainer.alpha = 0.0;
  }

  return self;
}

- (void)dealloc
{
  [self _stopObservingScrollView];
}

#pragma mark - RCTComponentViewProtocol

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<FoxRefreshControlComponentDescriptor>();
}

- (void)mountChildComponentView:(UIView<RCTComponentViewProtocol> *)childComponentView index:(NSInteger)index
{
  [_headerContainer insertSubview:childComponentView atIndex:index];
  [self _updateHeaderFrame];
}

- (void)unmountChildComponentView:(UIView<RCTComponentViewProtocol> *)childComponentView index:(NSInteger)index
{
  [childComponentView removeFromSuperview];
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  [self _detach];
  _enabled = YES;
  _pullThreshold = 80.0;
  _holdHeight = 80.0;
  _indicatorTopInset = 0.0;
  _isPulling = NO;
  _thresholdReached = NO;
  _isRefreshing = NO;
  _isRetracting = NO;
  _pendingEndRefreshing = NO;
  _isUpdatingInset = NO;
  _revealArmed = NO;
  _revealScheduled = NO;
  [NSObject cancelPreviousPerformRequestsWithTarget:self
                                         selector:@selector(_armReveal)
                                           object:nil];
  _appliedHoldInset = 0.0;
  _expectedTopInset = 0.0;
  _retractGeneration++;
  _lastEmittedProgress = -1;
  _recycled = YES;
}

- (void)updateProps:(const Props::Shared &)props oldProps:(const Props::Shared &)oldProps
{
  const auto &oldConcreteProps = static_cast<const FoxRefreshControlProps &>(*_props);
  const auto &newConcreteProps = static_cast<const FoxRefreshControlProps &>(*props);

  if (_recycled || newConcreteProps.enabled != oldConcreteProps.enabled) {
    _enabled = newConcreteProps.enabled;
  }

  if (_recycled || newConcreteProps.pullThreshold != oldConcreteProps.pullThreshold) {
    _pullThreshold = MAX(1.0, (CGFloat)newConcreteProps.pullThreshold);
  }

  if (_recycled || newConcreteProps.holdHeight != oldConcreteProps.holdHeight) {
    CGFloat nextHoldHeight = MAX(1.0, (CGFloat)newConcreteProps.holdHeight);
    if (_appliedHoldInset > 0.0 && _scrollViewComponentView.scrollView) {
      CGFloat delta = nextHoldHeight - _appliedHoldInset;
      [self _adjustContentInsetBy:delta preserveOffset:YES];
      _appliedHoldInset = nextHoldHeight;
    }
    _holdHeight = nextHoldHeight;
  }

  if (_recycled || newConcreteProps.indicatorTopInset != oldConcreteProps.indicatorTopInset) {
    _indicatorTopInset = (CGFloat)newConcreteProps.indicatorTopInset;
  }

  [super updateProps:props oldProps:oldProps];

  if (_recycled || newConcreteProps.refreshing != oldConcreteProps.refreshing) {
    if (newConcreteProps.refreshing) {
      [self _beginRefreshingProgrammatically];
    } else {
      [self _endRefreshing];
    }
  }

  [self _updateHeaderFrame];
  _recycled = NO;
}

#pragma mark - Attaching & Detaching

- (void)didMoveToSuperview
{
  [super didMoveToSuperview];
  if (self.superview) {
    [self _attach];
  } else {
    [self _detach];
  }
}

- (void)_attach
{
  if (_scrollViewComponentView) {
    [self _detach];
  }

  _scrollViewComponentView = [RCTScrollViewComponentView findScrollViewComponentViewForView:self];
  UIScrollView *scrollView = _scrollViewComponentView.scrollView;
  if (!scrollView) {
    return;
  }

  if (_headerContainer.superview != scrollView) {
    [scrollView addSubview:_headerContainer];
  }

  [self _startObservingScrollView:scrollView];

  const auto &concreteProps = static_cast<const FoxRefreshControlProps &>(*_props);
  if (concreteProps.refreshing) {
    [self _beginRefreshingProgrammatically];
  }

  [self _updateHeaderFrame];
}

- (void)_detach
{
  UIScrollView *scrollView = _observedScrollView ?: _scrollViewComponentView.scrollView;
  [self _stopObservingScrollView];

  if (scrollView && _appliedHoldInset > 0.0) {
    CGFloat delta = -_appliedHoldInset;
    _appliedHoldInset = 0.0;
    _expectedTopInset = 0.0;
    [self _adjustContentInsetBy:delta onScrollView:scrollView preserveOffset:NO];
  }

  _retractGeneration++;
  _headerContainer.alpha = 0.0;
  _revealArmed = NO;
  _revealScheduled = NO;
  [NSObject cancelPreviousPerformRequestsWithTarget:self
                                         selector:@selector(_armReveal)
                                           object:nil];
  [_headerContainer removeFromSuperview];
  _scrollViewComponentView = nil;
  _isPulling = NO;
  _thresholdReached = NO;
  _isRefreshing = NO;
  _isRetracting = NO;
  _pendingEndRefreshing = NO;
  _lastEmittedProgress = -1;
}

#pragma mark - KVO

- (void)_startObservingScrollView:(UIScrollView *)scrollView
{
  if (_isObserving) {
    [self _stopObservingScrollView];
  }

  _observedScrollView = scrollView;
  [scrollView addObserver:self
               forKeyPath:@"contentOffset"
                  options:NSKeyValueObservingOptionNew
                  context:kFoxRefreshContentOffsetContext];
  [scrollView addObserver:self
               forKeyPath:@"contentInset"
                  options:NSKeyValueObservingOptionNew
                  context:kFoxRefreshContentInsetContext];
  [scrollView.panGestureRecognizer addObserver:self
                                    forKeyPath:@"state"
                                       options:NSKeyValueObservingOptionNew
                                       context:kFoxRefreshPanStateContext];
  _isObserving = YES;
}

- (void)_stopObservingScrollView
{
  if (!_isObserving) {
    return;
  }

  UIScrollView *scrollView = _observedScrollView;
  if (scrollView) {
    [scrollView removeObserver:self forKeyPath:@"contentOffset" context:kFoxRefreshContentOffsetContext];
    [scrollView removeObserver:self forKeyPath:@"contentInset" context:kFoxRefreshContentInsetContext];
    [scrollView.panGestureRecognizer removeObserver:self forKeyPath:@"state" context:kFoxRefreshPanStateContext];
  }
  _observedScrollView = nil;
  _isObserving = NO;
}

- (void)observeValueForKeyPath:(NSString *)keyPath
                      ofObject:(id)object
                        change:(NSDictionary<NSKeyValueChangeKey, id> *)change
                       context:(void *)context
{
  if (context == kFoxRefreshContentOffsetContext) {
    [self _handleContentOffsetChanged];
  } else if (context == kFoxRefreshContentInsetContext) {
    [self _handleContentInsetChanged];
  } else if (context == kFoxRefreshPanStateContext) {
    [self _handlePanStateChanged];
  } else {
    [super observeValueForKeyPath:keyPath ofObject:object change:change context:context];
  }
}

#pragma mark - Scroll & Gesture Handling

- (CGFloat)_baseAdjustedTopForScrollView:(UIScrollView *)scrollView
{
  return MAX(0.0, scrollView.adjustedContentInset.top - _appliedHoldInset);
}

- (CGFloat)_overscrollForScrollView:(UIScrollView *)scrollView
{
  CGFloat baseTop = [self _baseAdjustedTopForScrollView:scrollView];
  return MAX(0.0, -(scrollView.contentOffset.y + baseTop));
}

- (void)_handleContentInsetChanged
{
  if (_isUpdatingInset || _appliedHoldInset <= 0.0) {
    return;
  }

  // If Fabric overwrote scrollView.contentInset.top from a JS prop update while
  // holding open, re-apply our hold inset so the indicator never collapses.
  // Ignore unrelated inset changes (e.g. contentInset.bottom from keyboard).
  UIScrollView *scrollView = _observedScrollView;
  if (!scrollView || scrollView.contentInset.top >= _expectedTopInset - 0.5) {
    return;
  }

  [self _adjustContentInsetBy:_appliedHoldInset onScrollView:scrollView preserveOffset:YES];
  [self _updateHeaderFrame];
}

- (void)_handleContentOffsetChanged
{
  UIScrollView *scrollView = _observedScrollView;
  if (!scrollView) {
    return;
  }

  [self _updateHeaderFrame];

  if (!_enabled || _isRefreshing || _isRetracting) {
    return;
  }

  CGFloat overscroll = [self _overscrollForScrollView:scrollView];

  if (scrollView.isDragging) {
    if (overscroll > 0.0) {
      if (!_isPulling) {
        _isPulling = YES;
        _thresholdReached = NO;
        _lastEmittedProgress = -1;
        [self _emitPullStateChange:"pulling"];
      }

      double progress = MIN(MAX((overscroll / _pullThreshold) * 100.0, 0.0), 100.0);
      NSInteger roundedProgress = (NSInteger)llround(progress);
      if (roundedProgress != _lastEmittedProgress) {
        _lastEmittedProgress = roundedProgress;
        [self _emitPullProgress:progress distance:overscroll isPulling:YES];
      }

      if (progress >= 100.0 && !_thresholdReached) {
        _thresholdReached = YES;
        [self _emitPullStateChange:"threshold"];
      } else if (progress < 100.0 && _thresholdReached) {
        _thresholdReached = NO;
      }
    } else if (_isPulling) {
      _isPulling = NO;
      _thresholdReached = NO;
      _lastEmittedProgress = -1;
      [self _emitPullProgress:0.0 distance:0.0 isPulling:NO];
      [self _emitPullStateChange:"cancelled"];
    }
  } else if (_lastEmittedProgress > 0) {
    // Follow UIScrollView's native spring-back after a cancelled pull.
    double progress = MIN(MAX((overscroll / _pullThreshold) * 100.0, 0.0), 100.0);
    NSInteger roundedProgress = (NSInteger)llround(progress);
    if (roundedProgress != _lastEmittedProgress) {
      _lastEmittedProgress = roundedProgress;
      [self _emitPullProgress:progress distance:overscroll isPulling:NO];
    }
    if (overscroll <= 0.5) {
      _lastEmittedProgress = -1;
    }
  }
}

- (void)_handlePanStateChanged
{
  UIScrollView *scrollView = _observedScrollView;
  if (!scrollView) {
    return;
  }

  UIGestureRecognizerState state = scrollView.panGestureRecognizer.state;
  BOOL isEnded =
      state == UIGestureRecognizerStateEnded ||
      state == UIGestureRecognizerStateCancelled ||
      state == UIGestureRecognizerStateFailed;

  if (!isEnded) {
    return;
  }

  if (_pendingEndRefreshing) {
    _pendingEndRefreshing = NO;
    [self _releaseHoldInset];
    return;
  }

  if (!_isPulling) {
    return;
  }

  _isPulling = NO;
  CGFloat overscroll = [self _overscrollForScrollView:scrollView];
  BOOL shouldCommit = _enabled && (_thresholdReached || overscroll >= _pullThreshold);
  _thresholdReached = NO;

  if (shouldCommit) {
    _isRefreshing = YES;
    _lastEmittedProgress = -1;
    // Add holdHeight to contentInset.top without altering contentOffset:
    // UIScrollView's own single deceleration spring glides smoothly from
    // -overscroll to -(baseTop + holdHeight) with zero double-bounce.
    [self _applyHoldInset];
    [self _emitRefresh];
  } else {
    _lastEmittedProgress = -1;
    [self _cancelScheduledReveal];
    _revealArmed = NO;
    [self _updateHeaderVisibilityAnimated:NO];
    [self _emitPullStateChange:"cancelled"];
  }
}

#pragma mark - Refresh Lifecycle

- (void)_beginRefreshingProgrammatically
{
  UIScrollView *scrollView = _observedScrollView ?: _scrollViewComponentView.scrollView;
  if (!scrollView || _isRefreshing) {
    return;
  }

  _retractGeneration++;
  _isRetracting = NO;
  _isRefreshing = YES;
  _isPulling = NO;
  _thresholdReached = NO;
  _pendingEndRefreshing = NO;

  CGFloat baseTop = [self _baseAdjustedTopForScrollView:scrollView];
  BOOL isNearTop = scrollView.contentOffset.y >= -baseTop - 1.0 &&
      scrollView.contentOffset.y <= -baseTop + 1.0;

  [self _applyHoldInset];

  if (isNearTop && !scrollView.isDragging) {
    CGPoint targetOffset = CGPointMake(scrollView.contentOffset.x, -(baseTop + _holdHeight));
    [scrollView setContentOffset:targetOffset animated:YES];
  }
}

- (void)_endRefreshing
{
  if (!_isRefreshing && _appliedHoldInset <= 0.0) {
    return;
  }

  _isRefreshing = NO;

  UIScrollView *scrollView = _observedScrollView ?: _scrollViewComponentView.scrollView;
  if (!scrollView || _appliedHoldInset <= 0.0) {
    [self _emitPullStateChange:"idle"];
    return;
  }

  // Never collapse contentInset while the user's finger is still dragging
  // (avoids UIKit mid-drag snap/double-bounce).
  if (scrollView.isDragging) {
    _pendingEndRefreshing = YES;
    return;
  }

  [self _releaseHoldInset];
}

- (void)_applyHoldInset
{
  UIScrollView *scrollView = _observedScrollView ?: _scrollViewComponentView.scrollView;
  if (!scrollView || _appliedHoldInset > 0.0) {
    return;
  }

  _appliedHoldInset = _holdHeight;
  [self _adjustContentInsetBy:_holdHeight onScrollView:scrollView preserveOffset:YES];
  [self _updateHeaderFrame];
}

- (void)_releaseHoldInset
{
  UIScrollView *scrollView = _observedScrollView ?: _scrollViewComponentView.scrollView;
  if (!scrollView || _appliedHoldInset <= 0.0) {
    _isRetracting = NO;
    [self _emitPullStateChange:"idle"];
    return;
  }

  CGFloat delta = _appliedHoldInset;
  CGFloat baseTop = [self _baseAdjustedTopForScrollView:scrollView];
  BOOL isInHeaderArea = scrollView.contentOffset.y < -baseTop;
  _appliedHoldInset = 0.0;
  _expectedTopInset = 0.0;
  _isRetracting = YES;
  NSUInteger generation = ++_retractGeneration;

  __weak RCTFoxRefreshControlComponentView *weakSelf = self;
  [UIView animateWithDuration:0.35
                        delay:0.0
       usingSpringWithDamping:1.0
        initialSpringVelocity:0.0
                      options:(UIViewAnimationOptionAllowUserInteraction |
                               UIViewAnimationOptionBeginFromCurrentState)
                   animations:^{
                     RCTFoxRefreshControlComponentView *strongSelf = weakSelf;
                     if (!strongSelf || strongSelf->_retractGeneration != generation) {
                       return;
                     }
                     [strongSelf _adjustContentInsetBy:-delta
                                          onScrollView:scrollView
                                        preserveOffset:NO];
                     if (isInHeaderArea) {
                       scrollView.contentOffset =
                           CGPointMake(scrollView.contentOffset.x, -baseTop);
                     }
                     [strongSelf _updateHeaderFrame];
                   }
                   completion:^(__unused BOOL finished) {
                     RCTFoxRefreshControlComponentView *strongSelf = weakSelf;
                     if (!strongSelf || strongSelf->_retractGeneration != generation) {
                       return;
                     }
                     strongSelf->_isRetracting = NO;
                     strongSelf->_revealArmed = NO;
                     strongSelf->_revealScheduled = NO;
                     strongSelf->_lastEmittedProgress = -1;
                     [strongSelf _updateHeaderFrame];
                     [strongSelf _emitPullStateChange:"idle"];
                   }];
}

- (void)_adjustContentInsetBy:(CGFloat)delta preserveOffset:(BOOL)preserveOffset
{
  UIScrollView *scrollView = _observedScrollView ?: _scrollViewComponentView.scrollView;
  if (!scrollView) {
    return;
  }
  [self _adjustContentInsetBy:delta onScrollView:scrollView preserveOffset:preserveOffset];
}

- (void)_adjustContentInsetBy:(CGFloat)delta
                 onScrollView:(UIScrollView *)scrollView
               preserveOffset:(BOOL)preserveOffset
{
  CGPoint previousOffset = scrollView.contentOffset;
  _isUpdatingInset = YES;
  UIEdgeInsets inset = scrollView.contentInset;
  inset.top = MAX(0.0, inset.top + delta);
  scrollView.contentInset = inset;
  if (_appliedHoldInset > 0.0) {
    _expectedTopInset = inset.top;
  }
  if (preserveOffset) {
    scrollView.contentOffset = previousOffset;
  }
  _isUpdatingInset = NO;
}

#pragma mark - Reveal Debounce

- (void)_cancelScheduledReveal
{
  if (_revealScheduled) {
    [NSObject cancelPreviousPerformRequestsWithTarget:self
                                           selector:@selector(_armReveal)
                                             object:nil];
    _revealScheduled = NO;
  }
}

- (void)_armReveal
{
  _revealScheduled = NO;
  UIScrollView *scrollView = _observedScrollView ?: _scrollViewComponentView.scrollView;
  if (!scrollView) {
    return;
  }
  CGFloat overscroll = [self _overscrollForScrollView:scrollView];
  if ((scrollView.isDragging && overscroll >= kFoxMinVisibleOverscroll) ||
      _isRefreshing ||
      _appliedHoldInset > 0.0) {
    _revealArmed = YES;
    [self _updateHeaderVisibilityAnimated:YES];
  }
}

- (void)_updateHeaderVisibilityAnimated:(BOOL)animated
{
  BOOL shouldShow = _revealArmed || _isRefreshing || _appliedHoldInset > 0.0 || _isRetracting;
  CGFloat targetAlpha = shouldShow ? 1.0 : 0.0;
  if (fabs(_headerContainer.alpha - targetAlpha) < 0.01) {
    return;
  }

  if (animated && shouldShow) {
    UIView *header = _headerContainer;
    [UIView animateWithDuration:kFoxRevealFadeDuration
                          delay:0.0
                        options:UIViewAnimationOptionBeginFromCurrentState |
                                UIViewAnimationOptionAllowUserInteraction
                     animations:^{
                       header.alpha = 1.0;
                     }
                     completion:nil];
  } else {
    _headerContainer.alpha = targetAlpha;
  }
}

#pragma mark - Layout

- (void)_updateHeaderFrame
{
  UIScrollView *scrollView = _observedScrollView ?: _scrollViewComponentView.scrollView;
  if (!scrollView) {
    return;
  }

  CGFloat baseTop = [self _baseAdjustedTopForScrollView:scrollView];
  CGFloat overscroll = [self _overscrollForScrollView:scrollView];
  CGFloat effectiveTopOffset = MAX(0.0, _indicatorTopInset - baseTop);
  CGFloat width = scrollView.bounds.size.width;

  // Clip _headerContainer to the revealed gap below the top wall
  // (scrollView.contentOffset.y + MAX(baseTop, _indicatorTopInset)) so the Fox
  // emerges from behind the header/tab-bar wall instead of rendering above it.
  CGFloat wallY = scrollView.contentOffset.y + MAX(baseTop, _indicatorTopInset);
  CGFloat revealedHeight = MAX(0.0, effectiveTopOffset - wallY);
  CGFloat fullHeight = MAX(_holdHeight, revealedHeight);

  _headerContainer.frame = CGRectMake(0.0, wallY, width, revealedHeight);

  if (_isRefreshing || _appliedHoldInset > 0.0 || _isRetracting) {
    [self _cancelScheduledReveal];
    _revealArmed = YES;
    [self _updateHeaderVisibilityAnimated:NO];
  } else if (overscroll >= kFoxImmediateRevealOverscroll && scrollView.isDragging) {
    [self _cancelScheduledReveal];
    if (!_revealArmed) {
      _revealArmed = YES;
      [self _updateHeaderVisibilityAnimated:YES];
    }
  } else if (overscroll >= kFoxMinVisibleOverscroll && scrollView.isDragging) {
    if (!_revealArmed && !_revealScheduled) {
      _revealScheduled = YES;
      [self performSelector:@selector(_armReveal)
                 withObject:nil
                 afterDelay:kFoxRevealDelaySeconds
                    inModes:@[ NSRunLoopCommonModes ]];
    }
  } else if (overscroll < kFoxMinVisibleOverscroll) {
    [self _cancelScheduledReveal];
    _revealArmed = NO;
    [self _updateHeaderVisibilityAnimated:NO];
  }

  CGFloat centerY = revealedHeight - fullHeight * 0.5;
  for (UIView *subview in _headerContainer.subviews) {
    subview.center = CGPointMake(width * 0.5, centerY);
  }
}

#pragma mark - Events

- (void)_emitPullProgress:(double)progress distance:(double)distance isPulling:(BOOL)isPulling
{
  if (!_eventEmitter) {
    return;
  }
  static_cast<const FoxRefreshControlEventEmitter &>(*_eventEmitter).onPullProgress({
      .progress = progress,
      .distance = distance,
      .isPulling = static_cast<bool>(isPulling),
  });
}

- (void)_emitRefresh
{
  if (!_eventEmitter) {
    return;
  }
  static_cast<const FoxRefreshControlEventEmitter &>(*_eventEmitter).onRefresh({});
}

- (void)_emitPullStateChange:(const char *)state
{
  if (!_eventEmitter) {
    return;
  }
  static_cast<const FoxRefreshControlEventEmitter &>(*_eventEmitter).onPullStateChange({
      .state = std::string(state),
  });
}

@end

Class<RCTComponentViewProtocol> RCTFoxRefreshControlCls(void)
{
  return RCTFoxRefreshControlComponentView.class;
}

void RCTRegisterFoxRefreshControlComponentView(void)
{
  [[RCTComponentViewFactory currentComponentViewFactory]
      registerComponentViewClass:RCTFoxRefreshControlComponentView.class];
}
