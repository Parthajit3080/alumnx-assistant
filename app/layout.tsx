import '@fontsource-variable/inter'
import './style.css'
export const metadata={title:'Alumnx • AI Assistant',description:'Explore Alumnx AI Labs programs and job opportunities.'}
export default function RootLayout({children}:{children:React.ReactNode}){
 return <html lang="en"><body>{children}</body></html>
}
