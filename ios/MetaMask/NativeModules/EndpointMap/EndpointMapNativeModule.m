#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>

#import "MMEndpointMapStore.h"

/** Receives the active endpoint map from JS (`app/core/EndpointMap/nativeSync.ts`). */
@interface EndpointMapNativeModule : NSObject <RCTBridgeModule>
@end

@implementation EndpointMapNativeModule

RCT_EXPORT_MODULE(EndpointMapNative);

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_EXPORT_METHOD(setActiveHostMap:(NSString *)payload)
{
  [MMEndpointMapStore.sharedStore updateWithPayload:payload];
}

RCT_EXPORT_METHOD(clear)
{
  [MMEndpointMapStore.sharedStore clear];
}

@end
