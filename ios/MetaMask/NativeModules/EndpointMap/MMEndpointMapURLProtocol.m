#import "MMEndpointMapURLProtocol.h"
#import "MMEndpointMapStore.h"

static NSString *const MMEndpointMapHandledKey = @"MMEndpointMapHandled";

@interface MMEndpointMapURLProtocol () <NSURLSessionDataDelegate>
@property (nonatomic, strong, nullable) NSURLSession *session;
@property (nonatomic, strong, nullable) NSThread *clientThread;
@property (nonatomic, copy, nullable) NSArray<NSString *> *modes;
@property (atomic, assign) BOOL stopped;
@end

@implementation MMEndpointMapURLProtocol

+ (BOOL)canInitWithRequest:(NSURLRequest *)request
{
  if ([NSURLProtocol propertyForKey:MMEndpointMapHandledKey inRequest:request] != nil) {
    return NO;
  }
  return [MMEndpointMapStore.sharedStore preparedRequestForRequest:request] != nil;
}

+ (NSURLRequest *)canonicalRequestForRequest:(NSURLRequest *)request
{
  return request;
}

- (void)startLoading
{
  NSURLRequest *prepared = [MMEndpointMapStore.sharedStore preparedRequestForRequest:self.request] ?: self.request;
  NSMutableURLRequest *request = [prepared mutableCopy];
  [NSURLProtocol setProperty:@YES forKey:MMEndpointMapHandledKey inRequest:request];

  // Client callbacks must run on the thread (and run loop modes) that started the load.
  self.clientThread = NSThread.currentThread;
  NSMutableArray<NSString *> *modes = [NSMutableArray arrayWithObject:NSDefaultRunLoopMode];
  NSString *currentMode = NSRunLoop.currentRunLoop.currentMode;
  if (currentMode != nil && ![currentMode isEqualToString:NSDefaultRunLoopMode]) {
    [modes addObject:currentMode];
  }
  self.modes = modes;

  self.session = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.defaultSessionConfiguration
                                               delegate:self
                                          delegateQueue:nil];
  [[self.session dataTaskWithRequest:request] resume];
}

- (void)stopLoading
{
  self.stopped = YES;
  [self.session invalidateAndCancel];
  self.session = nil;
}

- (void)performOnClientThread:(dispatch_block_t)block
{
  NSThread *thread = self.clientThread;
  if (thread == nil) {
    return;
  }
  [self performSelector:@selector(runClientBlock:)
               onThread:thread
             withObject:[block copy]
          waitUntilDone:NO
                  modes:self.modes ?: @[ NSDefaultRunLoopMode ]];
}

- (void)runClientBlock:(dispatch_block_t)block
{
  if (!self.stopped) {
    block();
  }
}

static BOOL MMEndpointMapCarriesKey(NSURLSessionTask *task)
{
  return [task.originalRequest valueForHTTPHeaderField:MMEndpointMapCirruswayHeader] != nil;
}

#pragma mark - NSURLSessionDataDelegate

- (void)URLSession:(NSURLSession *)session
                          task:(NSURLSessionTask *)task
    willPerformHTTPRedirection:(NSHTTPURLResponse *)response
                    newRequest:(NSURLRequest *)request
             completionHandler:(void (^)(NSURLRequest *_Nullable))completionHandler
{
  // Declining delivers the 3xx itself, which didReceiveResponse then rejects.
  completionHandler(MMEndpointMapCarriesKey(task) ? nil : request);
}

- (void)URLSession:(NSURLSession *)session
              dataTask:(NSURLSessionDataTask *)dataTask
    didReceiveResponse:(NSURLResponse *)response
     completionHandler:(void (^)(NSURLSessionResponseDisposition))completionHandler
{
  NSInteger status = [response isKindOfClass:[NSHTTPURLResponse class]]
      ? ((NSHTTPURLResponse *)response).statusCode
      : 0;
  if (status >= 300 && status < 400 && MMEndpointMapCarriesKey(dataTask)) {
    completionHandler(NSURLSessionResponseCancel);
    NSError *error = [NSError errorWithDomain:NSURLErrorDomain
                                         code:NSURLErrorBadServerResponse
                                     userInfo:@{ NSLocalizedDescriptionKey : @"Redirect rejected for a Cirrusway request" }];
    [self performOnClientThread:^{
      [self.client URLProtocol:self didFailWithError:error];
    }];
    return;
  }
  [self performOnClientThread:^{
    [self.client URLProtocol:self didReceiveResponse:response cacheStoragePolicy:NSURLCacheStorageNotAllowed];
  }];
  completionHandler(NSURLSessionResponseAllow);
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)dataTask didReceiveData:(NSData *)data
{
  [self performOnClientThread:^{
    [self.client URLProtocol:self didLoadData:data];
  }];
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error
{
  [session finishTasksAndInvalidate];
  // A rejected redirect cancels the task after the client was already failed.
  if (error != nil && error.code == NSURLErrorCancelled && MMEndpointMapCarriesKey(task) &&
      [task.response isKindOfClass:[NSHTTPURLResponse class]] &&
      ((NSHTTPURLResponse *)task.response).statusCode >= 300 &&
      ((NSHTTPURLResponse *)task.response).statusCode < 400) {
    return;
  }
  [self performOnClientThread:^{
    if (error != nil) {
      [self.client URLProtocol:self didFailWithError:error];
    } else {
      [self.client URLProtocolDidFinishLoading:self];
    }
  }];
}

@end
