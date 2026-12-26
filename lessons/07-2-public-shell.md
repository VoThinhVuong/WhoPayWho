# What belongs in the offline cache

Opening a group combines two different resources. The HTML and JavaScript for the group screen are common to everyone. The JSON describing that group is private. A worker can make the former available after a reload even when the latter cannot be retrieved.

Compare a document request under `/g/` with a data request under `/groups/`. A navigation can use the generic app shell. Returning that HTML for a missing API endpoint would hide the HTTP failure and produce a JSON parse error. The same distinction matters for a Google callback, where the API must receive the original request.

## Verify the boundary

Visit a group containing a distinctive test name. Inspect Cache Storage for both private URLs and the name inside response bodies. Reload the deep link while disconnected. Expect reconnect instructions. Repeat from a new browser profile to distinguish a prepared cache from a first visit.

ASP.NET Core endpoint filters authorize each group request that reaches the API. A worker serving a cached copy bypasses those filters. Go middleware, JavaScript server middleware and Python decorators have the same limitation. Keep private responses outside the service worker's asset cache.
