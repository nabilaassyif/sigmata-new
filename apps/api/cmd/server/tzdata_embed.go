package main

// Embed the IANA timezone database directly in the binary so time.LoadLocation
// resolves Indonesian and global timezones reliably even without host tzdata.
import _ "time/tzdata"
