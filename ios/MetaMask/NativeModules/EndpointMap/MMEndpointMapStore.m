#import "MMEndpointMapStore.h"
#import "MMEndpointMapURLProtocol.h"

#import <React/RCTHTTPRequestHandler.h>
#import <SDWebImage/SDWebImage.h>

NSString *const MMEndpointMapCirruswayHeader = @"X-Cirrusway-Key";

static NSString *const MMEndpointMapDefaultsKey = @"MMEndpointMapActiveHostMap";
static NSString *const MMEndpointMapCirruswaySuffix = @".cirrusway.com";

@implementation MMEndpointMapStore {
  NSDictionary<NSString *, NSString *> *_exactHosts;
  NSArray<NSArray<NSString *> *> *_suffixRules;
  NSString *_key;
}

+ (MMEndpointMapStore *)sharedStore
{
  static MMEndpointMapStore *store;
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    store = [MMEndpointMapStore new];
    NSString *payload = [NSUserDefaults.standardUserDefaults stringForKey:MMEndpointMapDefaultsKey];
    if (payload != nil) {
      [store applyPayload:payload];
    }
  });
  return store;
}

- (instancetype)init
{
  if ((self = [super init])) {
    _exactHosts = @{};
    _suffixRules = @[];
    _key = @"";
  }
  return self;
}

- (BOOL)updateWithPayload:(NSString *)payload
{
  if (![self applyPayload:payload]) {
    return NO;
  }
  [NSUserDefaults.standardUserDefaults setObject:payload forKey:MMEndpointMapDefaultsKey];
  return YES;
}

- (void)clear
{
  [NSUserDefaults.standardUserDefaults removeObjectForKey:MMEndpointMapDefaultsKey];
  @synchronized (self) {
    _exactHosts = @{};
    _suffixRules = @[];
    _key = @"";
  }
}

- (BOOL)applyPayload:(NSString *)payload
{
  NSData *data = [payload dataUsingEncoding:NSUTF8StringEncoding];
  if (data == nil) {
    return NO;
  }
  id json = [NSJSONSerialization JSONObjectWithData:data options:0 error:nil];
  if (![json isKindOfClass:[NSDictionary class]] || ![json[@"rules"] isKindOfClass:[NSArray class]]) {
    return NO;
  }

  NSMutableDictionary<NSString *, NSString *> *exactHosts = [NSMutableDictionary dictionary];
  NSMutableArray<NSArray<NSString *> *> *suffixRules = [NSMutableArray array];
  for (id rule in (NSArray *)json[@"rules"]) {
    if (![rule isKindOfClass:[NSDictionary class]]) {
      continue;
    }
    id match = rule[@"match"];
    id from = rule[@"from"];
    id to = rule[@"to"];
    if (![from isKindOfClass:[NSString class]] || ![to isKindOfClass:[NSString class]] ||
        [from length] == 0 || [to length] == 0) {
      continue;
    }
    NSString *source = [from lowercaseString];
    NSString *target = [to lowercaseString];
    if ([match isEqual:@"exact"]) {
      exactHosts[source] = target;
    } else if ([match isEqual:@"suffix"]) {
      [suffixRules addObject:@[ source, target ]];
    }
  }

  id key = json[@"key"];
  NSString *trimmedKey = [key isKindOfClass:[NSString class]]
      ? [key stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]
      : @"";

  @synchronized (self) {
    _exactHosts = [exactHosts copy];
    _suffixRules = [suffixRules copy];
    _key = trimmedKey;
  }
  return YES;
}

- (nullable NSString *)targetHostForHost:(NSString *)host
{
  NSDictionary<NSString *, NSString *> *exactHosts;
  NSArray<NSArray<NSString *> *> *suffixRules;
  @synchronized (self) {
    exactHosts = _exactHosts;
    suffixRules = _suffixRules;
  }
  NSString *normalized = host.lowercaseString;
  NSString *exact = exactHosts[normalized];
  if (exact != nil) {
    return exact;
  }
  for (NSArray<NSString *> *rule in suffixRules) {
    NSString *suffix = rule[0];
    if (normalized.length > suffix.length && [normalized hasSuffix:suffix]) {
      return [[normalized substringToIndex:normalized.length - suffix.length] stringByAppendingString:rule[1]];
    }
  }
  return nil;
}

- (nullable NSString *)keyForURL:(NSURL *)url
{
  NSString *key;
  @synchronized (self) {
    key = _key;
  }
  NSString *scheme = url.scheme.lowercaseString;
  if (key.length == 0 || !([scheme isEqualToString:@"https"] || [scheme isEqualToString:@"http"])) {
    return nil;
  }
  return [url.host.lowercaseString hasSuffix:MMEndpointMapCirruswaySuffix] ? key : nil;
}

- (NSURL *)rewrittenURL:(NSURL *)url
{
  NSString *host = url.host;
  NSString *scheme = url.scheme.lowercaseString;
  if (host.length == 0 || !([scheme isEqualToString:@"https"] || [scheme isEqualToString:@"http"])) {
    return url;
  }
  NSString *target = [self targetHostForHost:host];
  if (target == nil) {
    return url;
  }
  NSURLComponents *components = [NSURLComponents componentsWithURL:url resolvingAgainstBaseURL:NO];
  components.host = target;
  return components.URL ?: url;
}

- (nullable NSURLRequest *)preparedRequestForRequest:(NSURLRequest *)request
{
  NSURL *url = request.URL;
  if (url == nil) {
    return nil;
  }
  NSURL *target = [self rewrittenURL:url];
  NSString *key = [self keyForURL:target];
  if (target == url && key == nil) {
    return nil;
  }
  NSMutableURLRequest *prepared = [request mutableCopy];
  prepared.URL = target;
  if (key != nil) {
    [prepared setValue:key forHTTPHeaderField:MMEndpointMapCirruswayHeader];
  }
  return prepared;
}

- (NSString *)rewrittenURLString:(NSString *)urlString
{
  NSURL *url = [NSURL URLWithString:urlString];
  if (url == nil) {
    return urlString;
  }
  NSURL *target = [self rewrittenURL:url];
  return target == url ? urlString : target.absoluteString;
}

- (NSDictionary<NSString *, NSString *> *)headersForURLString:(NSString *)urlString
{
  NSURL *url = [NSURL URLWithString:urlString];
  NSString *key = url != nil ? [self keyForURL:url] : nil;
  return key != nil ? @{ MMEndpointMapCirruswayHeader : key } : @{};
}

@end

void MMEndpointMapInstallNativeHooks(void)
{
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    // React Native drops custom headers when it follows a redirect
    // (RCTHTTPRequestHandler resets them to cookies only), so the key never
    // reaches a redirect target on this path.
    RCTSetCustomHTTPRequestInterceptor(^NSURLRequest *_Nullable(NSURLRequest *request) {
      return [MMEndpointMapStore.sharedStore preparedRequestForRequest:request];
    });

    // SDWebImage keeps custom headers across redirects and lets per-request
    // context override its global request modifier, so expo-image goes through
    // a URL protocol instead. The shared downloader copies this configuration
    // when it is first created.
    NSURLSessionConfiguration *configuration = [NSURLSessionConfiguration defaultSessionConfiguration];
    configuration.protocolClasses =
        [@[ MMEndpointMapURLProtocol.class ] arrayByAddingObjectsFromArray:configuration.protocolClasses ?: @[]];
    SDWebImageDownloaderConfig.defaultDownloaderConfig.sessionConfiguration = configuration;
  });
}
