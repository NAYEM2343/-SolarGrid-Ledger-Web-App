#include <bits/stdc++.h>
using namespace std;

void solve() {
    int n,k;
    cin>>n>>k;
    string s;
    cin>>s;
    for(int i=0;i<s.length();i++)
    {
        if(k==0)
        {
            return;
        }
        else
        {
            if(s[i]=='o')
            {
                continue;
            }
            else
            {}
        }
    }
    int count=0;
    for(int i=0;i<n;i++)
    {
        if(s[i]=='o' ||s[i]=='w'||s[i]=='l')
        {
            count++;
        }
    }
    cout<<count<<endl;
}

int main() {
    ios_base::sync_with_stdio(false);
    cin.tie(NULL);
    int t;
    cin>>t;
    while(t--)
    {
        solve();
    }

    return 0;
}