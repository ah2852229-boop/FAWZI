
import React, { useState, useEffect, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleGenAI } from '@google/genai';

declare var L: any;

// FIX: Define User interface to provide strong typing for user objects.
interface User {
    name: string;
    email: string;
    password?: string;
    address: string;
    profilePicture: string;
}

const MOCK_DB = {
    USERS: 'neighbornet_users',
    POSTS: 'neighbornet_posts',
    CHATS: 'neighbornet_chats',
    CURRENT_USER: 'neighbornet_currentUser',
    NOTIFICATIONS: 'neighbornet_notifications',
};

const geocodeAddress = async (address: string): Promise<string> => {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    try {
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: `Provide the latitude and longitude for this address: "${address}". Return ONLY the coordinates in the format "Lat: [latitude], Lon: [longitude]". Do not include any other text or formatting.`,
            config: {
                tools: [{googleMaps: {}}],
            },
        });

        const text = response.text.trim();
        
        if (parseCoordinates(text)) {
            return text;
        } else {
            console.error("Geocoding failed: Unexpected response format from API:", text);
            throw new Error("Unexpected response format from API.");
        }
    } catch (error) {
        console.error("Error during geocoding:", error);
        throw error;
    }
};


const getFromDB = (key) => {
    try {
        const data = localStorage.getItem(key);
        return data ? JSON.parse(data) : [];
    } catch (error) {
        console.error(`Error reading from localStorage key “${key}”:`, error);
        return [];
    }
};

const saveToDB = (key, data) => {
    try {
        localStorage.setItem(key, JSON.stringify(data));
    } catch (error) {
        console.error(`Error saving to localStorage key “${key}”:`, error);
    }
};

const getInitialUser = (): User | null => {
    try {
        const userJson = localStorage.getItem(MOCK_DB.CURRENT_USER);
        return userJson ? JSON.parse(userJson) : null;
    } catch (error) {
        console.error('Could not parse user from localStorage', error);
        return null;
    }
};

const generateAvatar = (name: string): string => {
    if (!name) return '';

    const getInitials = (nameStr: string): string => {
        const names = nameStr.split(' ').filter(Boolean);
        if (names.length > 1) {
            return `${names[0][0]}${names[names.length - 1][0]}`.toUpperCase();
        }
        if (names.length === 1 && names[0].length > 1) {
            return names[0].substring(0, 2).toUpperCase();
        }
        return 'NN'; // NeighborNet
    };

    const hashCode = (str: string): number => {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
           hash = str.charCodeAt(i) + ((hash << 5) - hash);
        }
        return hash;
    }

    const intToRGB = (i: number): string => {
        // Ensure the generated color is not too light to provide good contrast with white text
        const c = (i & 0x00FFFFFF);
        let r = (c & 0xFF0000) >> 16;
        let g = (c & 0x00FF00) >> 8;
        let b = c & 0x0000FF;
        
        const brightness = (r * 299 + g * 587 + b * 114) / 1000;
        if (brightness > 150) {
            r = Math.max(0, r - 50);
            g = Math.max(0, g - 50);
            b = Math.max(0, b - 50);
        }
        const finalColor = (r << 16) | (g << 8) | b;
        return finalColor.toString(16).padStart(6, '0').toUpperCase();
    }
    
    const initials = getInitials(name);
    const color = intToRGB(hashCode(name));

    const svg = `
        <svg width="150" height="150" viewBox="0 0 150 150" xmlns="http://www.w3.org/2000/svg">
            <rect width="100%" height="100%" fill="#${color}" />
            <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-family="'Inter', sans-serif" font-size="60px" font-weight="600" fill="#ffffff">
                ${initials}
            </text>
        </svg>
    `.trim();

    return `data:image/svg+xml;base64,${btoa(svg)}`;
};

// Helper to find mentions in text and return user names
// FIX: Add types to function parameters to resolve 'property does not exist on type unknown' errors.
const findMentions = (text: string, userMap: Record<string, User>, authorName: string) => {
    if (!text) return [];
    const mentionRegex = /@(\w+)/g;
    const mentionedNames = new Set();
    let match;

    const usersByName = Object.values(userMap).reduce((acc: Record<string, User>, user) => {
        // Simple mapping, assumes unique names for this MVP
        acc[user.name.toLowerCase()] = user;
        return acc;
    }, {});
    
    while ((match = mentionRegex.exec(text)) !== null) {
        const username = match[1].toLowerCase();
        const mentionedUser = usersByName[username];
        
        if (mentionedUser && mentionedUser.name !== authorName) {
            mentionedNames.add(mentionedUser.name);
        }
    }
    
    return Array.from(mentionedNames);
};

const App = () => {
    const [currentUser, setCurrentUser] = useState<User | null>(getInitialUser);
    const [view, setView] = useState('feed'); // Manages view inside the app ('feed', 'profile', 'chats')
    const [authView, setAuthView] = useState('login'); // Manages login/signup view
    const [posts, setPosts] = useState(() => getFromDB(MOCK_DB.POSTS));
    // FIX: Type the 'users' state with the User interface.
    const [users, setUsers] = useState<User[]>(() => getFromDB(MOCK_DB.USERS));
    const [chats, setChats] = useState(() => getFromDB(MOCK_DB.CHATS));
    const [notifications, setNotifications] = useState(() => getFromDB(MOCK_DB.NOTIFICATIONS));
    const [modal, setModal] = useState({ isOpen: false, type: null, data: null });

    // --- Data Persistence using useEffect ---
    useEffect(() => {
        saveToDB(MOCK_DB.POSTS, posts);
    }, [posts]);

    useEffect(() => {
        saveToDB(MOCK_DB.USERS, users);
    }, [users]);
    
    useEffect(() => {
        saveToDB(MOCK_DB.CHATS, chats);
    }, [chats]);

    useEffect(() => {
        saveToDB(MOCK_DB.NOTIFICATIONS, notifications);
    }, [notifications]);

    useEffect(() => {
        if (currentUser) {
            saveToDB(MOCK_DB.CURRENT_USER, currentUser);
        } else {
            localStorage.removeItem(MOCK_DB.CURRENT_USER);
        }
    }, [currentUser]);
    // --- End of Data Persistence ---

    const userMap = useMemo(() => {
        // FIX: Provide a type for the accumulator to ensure userMap is correctly typed.
        return users.reduce((acc, user) => {
            acc[user.name] = user;
            return acc;
        }, {} as Record<string, User>);
    }, [users]);
    
    const addNotification = (notification) => {
        setNotifications(prev => [...prev, notification]);
    };

    const markNotificationsAsRead = () => {
        setNotifications(prev => prev.map(n => 
            n.recipientName === currentUser.name ? { ...n, read: true } : n
        ));
    };

    const findOrCreateChatForPost = (post) => {
        let chat = chats.find(c => c.postId === post.id);
        let chatExists = !!chat;
        
        if (!chat) {
            chat = {
                postId: post.id,
                members: [post.authorName],
                messages: [],
            };
        }

        if (!chat.members.includes(currentUser.name)) {
            chat.members.push(currentUser.name);
        }

        if (!chatExists) {
             setChats(prev => [...prev, chat]);
        } else {
             setChats(prev => prev.map(c => c.postId === post.id ? chat : c));
        }
        return chat;
    };

    const addMessageToChat = (postId, message) => {
        setChats(prevChats => prevChats.map(chat => {
            if (chat.postId === postId) {
                const newMessages = chat.messages ? [...chat.messages, message] : [message];
                return { ...chat, messages: newMessages };
            }
            return chat;
        }));
    };

    const openModal = (type, data = null) => {
        if (type === 'chat' && data.post) {
            const chatData = findOrCreateChatForPost(data.post);
            setModal({ isOpen: true, type, data: { ...data, chat: chatData } });
        } else {
            setModal({ isOpen: true, type, data });
        }
    };

    const closeModal = () => {
        setModal({ isOpen: false, type: null, data: null });
    };

    const addPost = (newPost) => {
        setPosts(prev => [newPost, ...prev]);

        // Handle mentions
        const mentionedUsers = findMentions(newPost.description, userMap, currentUser.name);
        mentionedUsers.forEach(name => {
            addNotification({
                id: Date.now() + Math.random(),
                recipientName: name,
                authorName: currentUser.name,
                text: 'mentioned you in a post',
                postId: newPost.id,
                read: false,
                timestamp: Date.now()
            });
        });
    };

    const updatePost = (updatedPost) => {
        setPosts(prev => prev.map(p => p.id === updatedPost.id ? updatedPost : p));
        
        // Handle mentions
        const mentionedUsers = findMentions(updatedPost.description, userMap, currentUser.name);
        mentionedUsers.forEach(name => {
             addNotification({
                id: Date.now() + Math.random(),
                recipientName: name,
                authorName: currentUser.name,
                text: 'mentioned you in a post',
                postId: updatedPost.id,
                read: false,
                timestamp: Date.now()
            });
        });
    };
    
    const deletePost = (postId) => {
        setPosts(prev => prev.filter(p => p.id !== postId));
    };

    const addComment = (postId, comment) => {
        setPosts(prev => prev.map(p => {
            if (p.id === postId) {
                const newComments = p.comments ? [...p.comments, comment] : [comment];
                return { ...p, comments: newComments };
            }
            return p;
        }));

        // Handle mentions
        const mentionedUsers = findMentions(comment.text, userMap, currentUser.name);
        mentionedUsers.forEach(name => {
             addNotification({
                id: Date.now() + Math.random(),
                recipientName: name,
                authorName: currentUser.name,
                text: 'mentioned you in a comment',
                postId: postId,
                read: false,
                timestamp: Date.now()
            });
        });
    };
    
    const addUser = (newUser) => {
        setUsers(prev => [...prev, newUser]);
    }
    
    const updateUser = (updatedUser) => {
        setUsers(prev => prev.map(u => u.name === updatedUser.name ? updatedUser : u));
        setCurrentUser(updatedUser);
    };

    const logout = () => {
        setCurrentUser(null);
    };
    
    const renderModal = () => {
        if (!modal.isOpen) return null;
        return (
            <div style={styles.modalOverlay} onClick={closeModal}>
                <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
                    <button onClick={closeModal} style={styles.closeButton}>&times;</button>
                    {modal.type === 'postForm' && <PostForm addPost={addPost} updatePost={updatePost} currentUser={currentUser} closeModal={closeModal} postToEdit={modal.data} users={users} />}
                    {modal.type === 'feedback' && <FeedbackForm closeModal={closeModal} />}
                    {modal.type === 'guidelines' && <CommunityGuidelines />}
                    {modal.type === 'deleteConfirm' && <DeleteConfirmation postData={modal.data} closeModal={closeModal} deletePost={deletePost} />}
                    {modal.type === 'viewPost' && modal.data.post && (
                        <PostCard 
                            post={modal.data.post} 
                            author={userMap[modal.data.post.authorName]} 
                            currentUser={currentUser} 
                            openModal={openModal} 
                            addComment={addComment} 
                            userMap={userMap} 
                            users={users} 
                        />
                    )}
                    {modal.type === 'chat' && modal.data.post && (
                        <ChatView
                            post={modal.data.post}
                            chat={modal.data.chat}
                            currentUser={currentUser}
                            userMap={userMap}
                            addMessageToChat={addMessageToChat}
                        />
                    )}
                </div>
            </div>
        );
    }
    
    if (!currentUser) {
        return authView === 'signup' ? 
            <SignUp setView={setAuthView} addUser={addUser} setCurrentUser={setCurrentUser} /> : 
            <Login setView={setAuthView} setCurrentUser={setCurrentUser} users={users}/>;
    }

    const renderAppView = () => {
        switch (view) {
            case 'feed':
                return <Feed posts={posts} userMap={userMap} currentUser={currentUser} openModal={openModal} addComment={addComment} users={users} />;
            case 'profile':
                return <Profile currentUser={currentUser} posts={posts.filter(p => p.authorName === currentUser.name)} updateUser={updateUser} openModal={openModal} addComment={addComment} userMap={userMap} users={users} />;
            case 'chats':
                return <ChatListView 
                    chats={chats.filter(c => c.members.includes(currentUser.name))} 
                    posts={posts} 
                    currentUser={currentUser} 
                    openModal={openModal}
                />;
            default:
                return <Feed posts={posts} userMap={userMap} currentUser={currentUser} openModal={openModal} addComment={addComment} users={users} />;
        }
    };

    return (
        <div style={styles.appContainer}>
            <Header setView={setView} logout={logout} notifications={notifications} currentUser={currentUser} userMap={userMap} markNotificationsAsRead={markNotificationsAsRead} chats={chats} />
            <main>
                {renderAppView()}
            </main>
            <FloatingActionButton onClick={() => openModal('postForm')} icon="+" />
            <FeedbackButton onClick={() => openModal('feedback')} />
            {renderModal()}
        </div>
    );
};

const Header = ({ setView, logout, notifications, currentUser, userMap, markNotificationsAsRead, chats }) => {
    const [showNotifications, setShowNotifications] = useState(false);
    
    const unreadCount = notifications.filter(n => n.recipientName === currentUser.name && !n.read).length;
    
    const userNotifications = notifications
        .filter(n => n.recipientName === currentUser.name)
        .sort((a, b) => b.timestamp - a.timestamp);

    const handleNotificationClick = () => {
        setShowNotifications(!showNotifications);
        if (!showNotifications && unreadCount > 0) {
            markNotificationsAsRead();
        }
    };
    
    const unreadChatCount = chats
        .filter(c => c.members.includes(currentUser.name))
        .filter(c => {
            if (c.messages.length === 0) return false;
            const lastMessage = c.messages[c.messages.length - 1];
            return lastMessage.authorName !== currentUser.name;
        }).length;

    return (
        <header style={styles.header}>
            <h1 style={styles.logo} onClick={() => setView('feed')}>شارعنا</h1>
            <nav style={styles.nav}>
                <button style={styles.navButton} onClick={() => setView('feed')}>Feed</button>
                <button style={styles.navButton} onClick={() => setView('chats')}>
                    Chats {unreadChatCount > 0 && <span style={styles.notificationBadge}>{unreadChatCount}</span>}
                </button>
                <button style={styles.navButton} onClick={() => setView('profile')}>Profile</button>
                <div style={{ position: 'relative' }}>
                    <button style={styles.navButton} onClick={handleNotificationClick}>
                        Notifications {unreadCount > 0 && <span style={styles.notificationBadge}>{unreadCount}</span>}
                    </button>
                    {showNotifications && (
                        <div style={styles.notificationsDropdown}>
                            {userNotifications.length > 0 ? userNotifications.map(n => {
                                const author = userMap[n.authorName];
                                return (
                                <div key={n.id} style={styles.notificationItem}>
                                    <strong>{author ? author.name : 'Someone'}</strong> {n.text}
                                </div>
                                )
                            }) : <div style={styles.notificationItem}>No notifications yet.</div>}
                        </div>
                    )}
                </div>
                <button style={styles.navButton} onClick={logout}>Logout</button>
            </nav>
        </header>
    );
};


const Login = ({ setView, setCurrentUser, users }) => {
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');

    const handleLogin = (e) => {
        e.preventDefault();
        const user = users.find(u => u.name === name && u.password === password);
        if (user) {
            setCurrentUser(user);
        } else {
            setError('Invalid username or password.');
        }
    };

    return (
        <div style={styles.authContainer}>
            <h2 style={styles.title}>Welcome Back!</h2>
            <form onSubmit={handleLogin}>
                <input type="text" placeholder="Username" value={name} onChange={e => setName(e.target.value)} required />
                <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required />
                {error && <p style={styles.error}>{error}</p>}
                <button type="submit" className="btn-primary" style={{width: '100%'}}>Log In</button>
            </form>
            <p style={styles.authSwitch}>Don't have an account? <span style={styles.link} onClick={() => setView('signup')}>Sign up</span></p>
        </div>
    );
};

const SignUp = ({ setView, addUser, setCurrentUser }) => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [address, setAddress] = useState('');
    const [agreed, setAgreed] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        navigator.geolocation.getCurrentPosition(
            (position) => {
                setAddress(`Lat: ${position.coords.latitude.toFixed(4)}, Lon: ${position.coords.longitude.toFixed(4)}`);
            },
            () => {
                console.log("Geolocation permission denied. Please enter address manually.");
            }
        );
    }, []);

    const handleSignUp = (e) => {
        e.preventDefault();
        if(!agreed) {
            setError("You must agree to the community guidelines.");
            return;
        }
        const users = getFromDB(MOCK_DB.USERS);
        if(users.find(u => u.name.toLowerCase() === name.toLowerCase())) {
            setError("An account with this username already exists.");
            return;
        }
        if(users.find(u => u.email === email)) {
            setError("An account with this email already exists.");
            return;
        }

        const newUser = { name, email, password, address, profilePicture: generateAvatar(name) };
        addUser(newUser);
        setCurrentUser(newUser);
    };
    
    return (
        <div style={styles.authContainer}>
            <h2 style={styles.title}>انضم إلى شارعنا</h2>
            <form onSubmit={handleSignUp}>
                <input type="text" placeholder="Username" value={name} onChange={e => setName(e.target.value)} required />
                <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required />
                <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required />
                <input type="text" placeholder="Address (auto-filled with location)" value={address} onChange={e => setAddress(e.target.value)} required />
                <div style={styles.checkboxContainer}>
                    <input type="checkbox" id="terms" checked={agreed} onChange={e => setAgreed(e.target.checked)} />
                    <label htmlFor="terms">I agree to the <span style={styles.link} onClick={(e) => {e.preventDefault(); alert('Community Guidelines: Be kind, be respectful, and be a good neighbor. No spam or commercial activity. Report any issues.')}}>Community Guidelines</span></label>
                </div>
                {error && <p style={styles.error}>{error}</p>}
                <button type="submit" className="btn-primary" style={{width: '100%'}}>Sign Up</button>
            </form>
            <p style={styles.authSwitch}>Already have an account? <span style={styles.link} onClick={() => setView('login')}>Log in</span></p>
        </div>
    );
};

const haversineDistance = (coords1, coords2) => {
    if (!coords1 || !coords2) return Infinity;

    const toRad = (x) => (x * Math.PI) / 180;
    const R = 6371; // Earth's radius in kilometers

    const dLat = toRad(coords2.lat - coords1.lat);
    const dLon = toRad(coords2.lon - coords1.lon);
    const lat1 = toRad(coords1.lat);
    const lat2 = toRad(coords2.lat);

    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const d = R * c;

    return d; // Distance in kilometers
};

const Feed = ({ posts, userMap, currentUser, openModal, addComment, users }) => {
    const [filter, setFilter] = useState('All');
    const [viewMode, setViewMode] = useState('list'); // 'list' or 'map'
    const [highlightedPost, setHighlightedPost] = useState(null);
    
    const NEARBY_RADIUS_KM = 5; // 5km radius for "nearby"

    const currentUserCoords = useMemo(() => parseCoordinates(currentUser.address), [currentUser.address]);

    const filteredPosts = useMemo(() => {
        let sortedPosts = [...posts].sort((a,b) => b.timestamp - a.timestamp);

        if (filter === 'Nearby') {
            if (!currentUserCoords) return [];
            return sortedPosts.filter(post => {
                const author = userMap[post.authorName];
                if (!author || !author.address) return false;
                const authorCoords = parseCoordinates(author.address);
                if (!authorCoords) return false;
                
                const distance = haversineDistance(currentUserCoords, authorCoords);
                return distance <= NEARBY_RADIUS_KM;
            });
        }

        if (filter !== 'All') {
            return sortedPosts.filter(post => post.postType === filter);
        }

        return sortedPosts;
    }, [posts, filter, currentUserCoords, userMap]);

    const handlePostSelect = (post) => {
        setHighlightedPost(post);
        setViewMode('map');
    };

    return (
        <div>
            <div style={styles.controlsContainer}>
                 <div style={styles.filterContainer}>
                    <button style={viewMode === 'list' ? styles.filterButtonActive : styles.filterButton} onClick={() => setViewMode('list')}>List View</button>
                    <button style={viewMode === 'map' ? styles.filterButtonActive : styles.filterButton} onClick={() => setViewMode('map')}>Map View</button>
                </div>
                <div style={styles.filterContainer}>
                    <button style={filter === 'All' ? styles.filterButtonActive : styles.filterButton} onClick={() => setFilter('All')}>All</button>
                    <button 
                        style={filter === 'Nearby' ? styles.filterButtonActive : styles.filterButton} 
                        onClick={() => setFilter('Nearby')}
                        disabled={!currentUserCoords}
                        title={!currentUserCoords ? "Your location is not available" : "Filter posts within 5km"}
                    >
                        Nearby
                    </button>
                    <button style={filter === 'Request' ? styles.filterButtonActive : styles.filterButton} onClick={() => setFilter('Request')}>Requests</button>
                    <button style={filter === 'Offer' ? styles.filterButtonActive : styles.filterButton} onClick={() => setFilter('Offer')}>Offers</button>
                </div>
            </div>
            {viewMode === 'list' ? (
                <div>
                {filteredPosts.length > 0 ? filteredPosts.map(post => (
                    <PostCard key={post.id} post={post} author={userMap[post.authorName]} currentUser={currentUser} openModal={openModal} addComment={addComment} userMap={userMap} users={users} onPostSelect={handlePostSelect} />
                )) : <p style={styles.emptyState}>{filter === 'Nearby' && !currentUserCoords ? 'Your location is not set. Please update your profile.' : 'No posts match the current filter.'}</p>}
                </div>
            ) : (
                <MapView posts={filteredPosts} userMap={userMap} openModal={openModal} currentUser={currentUser} highlightedPost={highlightedPost} />
            )}
        </div>
    );
};


const parseCoordinates = (address) => {
    if (!address || typeof address !== 'string') return null;
    const match = address.match(/Lat: ([\d.-]+), Lon: ([\d.-]+)/);
    if (match && match.length === 3) {
        return { lat: parseFloat(match[1]), lon: parseFloat(match[2]) };
    }
    return null;
};

const MapView = ({ posts, userMap, openModal, currentUser, highlightedPost }) => {
    const mapRef = React.useRef(null);
    const mapInstanceRef = React.useRef(null);
    const markersRef = React.useRef({});
    const [userCoords, setUserCoords] = useState(null);

    const postsWithCoords = useMemo(() => posts.map(post => {
        const author = userMap[post.authorName];
        const coords = author ? parseCoordinates(author.address) : null;
        return { ...post, coords };
    }).filter(p => p.coords !== null), [posts, userMap]);

    useEffect(() => {
        navigator.geolocation.getCurrentPosition(
            (position) => {
                setUserCoords({
                    lat: position.coords.latitude,
                    lon: position.coords.longitude,
                });
            },
            () => {
                const coordsFromProfile = parseCoordinates(currentUser.address);
                if (coordsFromProfile) {
                    setUserCoords(coordsFromProfile);
                }
                console.error("Geolocation permission denied. Falling back to profile address.");
            },
            { enableHighAccuracy: true }
        );
    }, [currentUser.address]);

    const handleViewPost = (post) => {
        openModal('viewPost', { post });
    };

    useEffect(() => {
        if (mapRef.current) {
            const map = mapInstanceRef.current ?? L.map(mapRef.current, { zoomControl: true });
            if (!mapInstanceRef.current) {
                mapInstanceRef.current = map;
                L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                }).addTo(map);
            }

            // Clear existing markers
            Object.values(markersRef.current).forEach((marker: any) => marker.remove());
            markersRef.current = {};

            const allPoints = postsWithCoords.map(p => [p.coords.lat, p.coords.lon]);
            if (userCoords) {
                allPoints.push([userCoords.lat, userCoords.lon]);
                
                const userIcon = L.divIcon({
                    className: '',
                    html: `<div style="background-color: var(--primary-color); width: 16px; height: 16px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);"></div>`,
                    iconSize: [22, 22],
                    iconAnchor: [11, 11],
                });
                const userMarker = L.marker([userCoords.lat, userCoords.lon], { icon: userIcon, zIndexOffset: 1000 }).addTo(map);
                userMarker.bindPopup("Your Location");
                markersRef.current['userLocation'] = userMarker;
            }

            if (allPoints.length > 0) {
                const bounds = L.latLngBounds(allPoints);
                map.fitBounds(bounds, { padding: [50, 50] });
            } else {
                map.setView([30.0444, 31.2357], 12); // Default to Cairo if no points
            }

            postsWithCoords.forEach(post => {
                const author = userMap[post.authorName];
                if (!author) return;

                const customIcon = L.divIcon({
                    className: '',
                    html: `<div style="background-color: ${post.postType === 'Request' ? 'var(--warning-color)' : 'var(--success-color)'}; width: 12px; height: 12px; border-radius: 50%; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.2); cursor: pointer;"></div>`,
                    iconSize: [16, 16],
                    iconAnchor: [8, 8],
                    popupAnchor: [0, -8]
                });

                const marker = L.marker([post.coords.lat, post.coords.lon], { icon: customIcon }).addTo(map);

                const popupContent = `
                    <div style="max-width: 200px">
                        <h4 style="font-size: 1rem; font-weight: 600; margin: 0 0 0.25rem 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${post.title}">${post.title}</h4>
                        <p style="font-size: 0.85rem; color: var(--text-secondary-color); margin: 0 0 0.75rem 0;">by ${author.name}</p>
                        <button id="view-post-btn-${post.id}" class="btn-secondary" style="width: 100%; padding: 0.5rem; font-size: 0.9rem;">View Post</button>
                    </div>
                `;
                marker.bindPopup(popupContent);

                marker.on('popupopen', () => {
                    const btn = document.getElementById(`view-post-btn-${post.id}`);
                    if (btn) {
                        btn.addEventListener('click', () => {
                            handleViewPost(post);
                            map.closePopup();
                        });
                    }
                });

                markersRef.current[post.id] = marker;
            });
        }
    }, [postsWithCoords, userMap, userCoords]);
    
     useEffect(() => {
        if (highlightedPost && mapInstanceRef.current) {
            const marker = markersRef.current[highlightedPost.id];
            const postData = postsWithCoords.find(p => p.id === highlightedPost.id);
            
            if (marker && postData?.coords) {
                const map = mapInstanceRef.current;
                map.flyTo([postData.coords.lat, postData.coords.lon], 16, {
                    animate: true,
                    duration: 1
                });
                setTimeout(() => {
                    marker.openPopup();
                }, 1000); 
            }
        }
    }, [highlightedPost, postsWithCoords]);

    const hasContent = postsWithCoords.length > 0 || userCoords;

    if (!hasContent) {
        return (
            <div style={{...styles.mapContainer, display: 'flex', alignItems: 'center', justifyContent: 'center'}}>
                <p style={styles.emptyState}>Could not determine your location and no posts are available to display.</p>
            </div>
        );
    }
    
    return (
        <>
            {postsWithCoords.length === 0 && (
                <p style={{...styles.emptyState, padding: '1rem 0', margin: '-1rem 0 1rem 0' }}>
                    Showing your location. There are no posts with location data to display.
                </p>
            )}
            <div ref={mapRef} style={styles.mapContainer}></div>
        </>
    );
};


// FIX: Add types to function parameters to resolve 'property does not exist on type unknown' errors.
const renderWithMentions = (text: string, userMap: Record<string, User>) => {
    if (!text) return text;
    const userNames = Object.values(userMap).map(u => u.name.toLowerCase());
    const mentionRegex = /@(\w+)/g;

    let lastIndex = 0;
    const result = [];
    let match;

    while ((match = mentionRegex.exec(text)) !== null) {
        if (match.index > lastIndex) {
            result.push(text.substring(lastIndex, match.index));
        }
        
        const username = match[1].toLowerCase();
        const userExists = userNames.includes(username);

        if (userExists) {
            result.push(<strong key={match.index} style={{ color: 'var(--primary-color)' }}>{match[0]}</strong>);
        } else {
            result.push(match[0]);
        }
        
        lastIndex = mentionRegex.lastIndex;
    }

    if (lastIndex < text.length) {
        result.push(text.substring(lastIndex));
    }

    return result.length > 0 ? result : text;
}


const PostCard: React.FC<{ post: any, author: any, currentUser: any, openModal: (type: string, data?: any) => void, addComment: (postId: number, comment: any) => void, userMap: any, users: any[], onPostSelect?: (post: any) => void }> = ({ post, author, currentUser, openModal, addComment, userMap, users, onPostSelect }) => {
    const [showComments, setShowComments] = useState(false);
    const [newComment, setNewComment] = useState('');
    const [mentionQuery, setMentionQuery] = useState('');
    const [showActionsMenu, setShowActionsMenu] = useState(false);

    if (!author) return null; // Don't render if author not found
    
    const handleCommentChange = (e) => {
        const text = e.target.value;
        setNewComment(text);
        const mentionMatch = text.match(/@(\w+)$/);
        if (mentionMatch) {
            setMentionQuery(mentionMatch[1]);
        } else {
            setMentionQuery('');
        }
    };

    const handleMentionSelect = (user) => {
        setNewComment(newComment.replace(/@(\w+)$/, `@${user.name} `));
        setMentionQuery('');
        document.getElementById(`comment-input-${post.id}`)?.focus();
    };

    const mentionSuggestions = useMemo(() => {
        if (!mentionQuery) return [];
        return users.filter(user =>
            user.name.toLowerCase().startsWith(mentionQuery.toLowerCase()) && user.name !== currentUser.name
        );
    }, [mentionQuery, users, currentUser.name]);

    const handleCommentSubmit = (e) => {
        e.preventDefault();
        if (!newComment.trim()) return;
        const comment = {
            id: Date.now(),
            authorName: currentUser.name,
            text: newComment,
            timestamp: Date.now(),
        };
        addComment(post.id, comment);
        setNewComment('');
        setMentionQuery('');
    };

    const postTypeStyle = {
        ...styles.tag,
        backgroundColor: post.postType === 'Request' ? 'var(--warning-color)' : 'var(--success-color)',
    };
    
    const handleCardClick = (e) => {
        // Prevent click from propagating if a button or interactive element inside the card was clicked
        if (e.target.closest('button, a, input')) {
            return;
        }
        if (onPostSelect) {
            onPostSelect(post);
        }
    };

    return (
        <div style={{...styles.card, ...(onPostSelect && { cursor: 'pointer' })}} onClick={handleCardClick}>
            <div style={styles.cardHeader}>
                <div style={styles.authorInfo}>
                    <img src={author.profilePicture} alt={author.name} style={styles.avatar} />
                    <div>
                        <p style={styles.authorName}>{author.name}</p>
                        <p style={styles.postDate}>{new Date(post.timestamp).toLocaleDateString()}</p>
                    </div>
                </div>
                 <div style={{ position: 'relative' }}>
                    <button onClick={() => setShowActionsMenu(!showActionsMenu)} style={styles.postMenuButton}>
                        &#8942;
                    </button>
                    {showActionsMenu && (
                        <div style={styles.postMenuDropdown}>
                            {currentUser && currentUser.name === post.authorName ? (
                                <>
                                    <button style={styles.postMenuItem} onClick={() => { openModal('postForm', post); setShowActionsMenu(false); }}>Edit Post</button>
                                    <button style={{...styles.postMenuItem, color: 'red'}} onClick={() => { openModal('deleteConfirm', { postId: post.id, postTitle: post.title }); setShowActionsMenu(false); }}>Delete Post</button>
                                </>
                            ) : (
                                <button style={styles.postMenuItem} onClick={() => { alert('Thank you for your report. A moderator will review this post.'); setShowActionsMenu(false); }}>Report Post</button>
                            )}
                        </div>
                    )}
                </div>
            </div>
            {post.image && <img src={post.image} alt={post.title} style={styles.postImage} />}
            <h3 style={styles.postTitle}>{post.title}</h3>
            <p style={styles.postDescription}>{renderWithMentions(post.description, userMap)}</p>
            <div>
                 <span style={postTypeStyle}>{post.postType}</span>
                 <span style={{...styles.tag, backgroundColor: '#e5e5ea', color: '#6c6c70', marginRight: '0.5rem'}}>{post.category}</span>
            </div>
            <div style={styles.cardActions}>
                 <button className="btn-primary" onClick={() => openModal('chat', { post })}>Join Chat</button>
            </div>
            <div style={styles.commentSection}>
                <button style={styles.commentsToggle} onClick={() => setShowComments(!showComments)}>
                    {showComments ? 'Hide' : 'Show'} Comments ({post.comments?.length || 0})
                </button>
                {showComments && (
                    <div>
                        <div style={styles.commentList}>
                            {post.comments && post.comments.length > 0 ? (
                                post.comments.sort((a,b) => a.timestamp - b.timestamp).map(comment => {
                                    const commentAuthor = userMap[comment.authorName];
                                    if (!commentAuthor) return null;
                                    return (
                                        <div key={comment.id} style={styles.comment}>
                                            <img src={commentAuthor.profilePicture} alt={commentAuthor.name} style={styles.commentAvatar} />
                                            <div>
                                                <p style={styles.authorName}>{commentAuthor.name}</p>
                                                <p>{renderWithMentions(comment.text, userMap)}</p>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <p style={styles.emptyStateSmall}>No comments yet. Be the first to comment!</p>
                            )}
                        </div>
                        <form onSubmit={handleCommentSubmit} style={{...styles.commentInputContainer, position: 'relative'}}>
                            <input
                                id={`comment-input-${post.id}`}
                                type="text"
                                style={styles.commentInput}
                                value={newComment}
                                onChange={handleCommentChange}
                                placeholder="Add a comment... @mention"
                                required
                            />
                            <button type="submit" className="btn-primary" style={{ borderRadius: '8px 0 0 8px' }}>Post</button>
                             {mentionSuggestions.length > 0 && (
                                <div style={styles.suggestionsContainer}>
                                    {mentionSuggestions.map(user => (
                                        <div key={user.email} style={styles.suggestionItem} onClick={() => handleMentionSelect(user)}>
                                            {user.name}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
};

const PostForm = ({ addPost, updatePost, currentUser, closeModal, postToEdit, users }) => {
    const isEditing = !!postToEdit;
    const [postType, setPostType] = useState(isEditing ? postToEdit.postType : 'Request');
    const [category, setCategory] = useState(isEditing ? postToEdit.category : 'Goods');
    const [title, setTitle] = useState(isEditing ? postToEdit.title : '');
    const [description, setDescription] = useState(isEditing ? postToEdit.description : '');
    const [image, setImage] = useState(isEditing ? postToEdit.image : null);
    const [mentionQuery, setMentionQuery] = useState('');
    
    const handleDescriptionChange = (e) => {
        const text = e.target.value;
        setDescription(text);
        const mentionMatch = text.match(/@(\w+)$/);
        if (mentionMatch) {
            setMentionQuery(mentionMatch[1]);
        } else {
            setMentionQuery('');
        }
    };

    const handleMentionSelect = (user) => {
        setDescription(description.replace(/@(\w+)$/, `@${user.name} `));
        setMentionQuery('');
        document.getElementById('post-description-textarea')?.focus();
    };

    const mentionSuggestions = useMemo(() => {
        if (!mentionQuery) return [];
        return users.filter(user =>
            user.name.toLowerCase().startsWith(mentionQuery.toLowerCase()) && user.name !== currentUser.name
        );
    }, [mentionQuery, users, currentUser.name]);


    const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            const reader = new FileReader();
            reader.onloadend = () => {
                setImage(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (isEditing) {
            const updatedPost = {
                ...postToEdit,
                postType,
                category,
                title,
                description,
                image,
            };
            updatePost(updatedPost);
        } else {
            const newPost = {
                id: Date.now(),
                authorName: currentUser.name,
                postType,
                category,
                title,
                description,
                image,
                timestamp: Date.now()
            };
            addPost(newPost);
        }
        closeModal();
    };

    return (
        <form onSubmit={handleSubmit}>
            <h2 style={styles.title}>{isEditing ? 'Edit Post' : 'Create a New Post'}</h2>
            <label>I want to make a...</label>
            <select value={postType} onChange={e => setPostType(e.target.value)}>
                <option value="Request">Request</option>
                <option value="Offer">Offer</option>
            </select>
            <label>Category</label>
            <select value={category} onChange={e => setCategory(e.target.value)}>
                <option value="Goods">Goods</option>
                <option value="Services">Services</option>
                <option value="Information">Information</option>
            </select>
            <label>Title</label>
            <input type="text" placeholder="e.g., Need to borrow a ladder" value={title} onChange={e => setTitle(e.target.value)} required />
            <label>Description</label>
            <div style={{ position: 'relative' }}>
                <textarea
                    id="post-description-textarea"
                    placeholder="Provide more details here... @mention"
                    value={description}
                    onChange={handleDescriptionChange}
                    style={{...styles.input, height: '100px', resize: 'vertical'}}
                    required
                />
                 {mentionSuggestions.length > 0 && (
                    <div style={{...styles.suggestionsContainer, bottom: 'calc(100% - 1rem)', left: 0, right: 0}}>
                        {mentionSuggestions.map(user => (
                            <div key={user.email} style={styles.suggestionItem} onClick={() => handleMentionSelect(user)}>
                                {user.name}
                            </div>
                        ))}
                    </div>
                )}
            </div>
             <label htmlFor="image-upload" className="btn-secondary" style={{display: 'block', textAlign: 'center', marginBottom: 'rem', cursor: 'pointer'}}>
                {image ? 'Change Image' : 'Upload an Image (Optional)'}
            </label>
            <input id="image-upload" type="file" accept="image/*" onChange={handleImageChange} style={{ display: 'none' }} />
            {image && <img src={image} alt="Preview" style={styles.imagePreview} />}
            <button type="submit" className="btn-primary" style={{width: '100%', marginTop: '1rem'}}>{isEditing ? 'Save Changes' : 'Post'}</button>
        </form>
    );
};

const Profile = ({ currentUser, posts, updateUser, openModal, addComment, userMap, users }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [name, setName] = useState(currentUser.name);
    const [address, setAddress] = useState(currentUser.address);
    const [profilePicture, setProfilePicture] = useState(currentUser.profilePicture);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handlePictureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];
            const reader = new FileReader();
            reader.onloadend = () => {
                setProfilePicture(reader.result as string);
            };
            reader.readAsDataURL(file);
        }
    };

    const handleSave = async () => {
        setError('');
        let finalAddress = currentUser.address;
        const isAddressChanged = address !== currentUser.address;

        if (isAddressChanged && !parseCoordinates(address)) {
            setIsLoading(true);
            try {
                const geocodedAddress = await geocodeAddress(address);
                finalAddress = geocodedAddress;
            } catch (e) {
                setError("Could not verify address. Please provide a more specific location or check your connection.");
                setIsLoading(false);
                return;
            } finally {
                setIsLoading(false);
            }
        } else {
            finalAddress = address;
        }
    
        let passwordToSet = currentUser.password;
        const isChangingPassword = newPassword || confirmPassword;
    
        if (isChangingPassword) {
            if (currentPassword !== currentUser.password) {
                setError('Current password is incorrect.');
                return;
            }
            if (newPassword.length < 1) {
                setError('New password cannot be empty.');
                return;
            }
            if (newPassword !== confirmPassword) {
                setError('New passwords do not match.');
                return;
            }
            passwordToSet = newPassword;
        }
    
        const updatedUser = {
            ...currentUser,
            name,
            profilePicture,
            address: finalAddress,
            password: passwordToSet,
        };
        
        updateUser(updatedUser);
        setIsEditing(false);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
    };

    const handleCancel = () => {
        setName(currentUser.name);
        setAddress(currentUser.address);
        setProfilePicture(currentUser.profilePicture);
        setError('');
        setIsEditing(false);
    };

    return (
        <div style={styles.profileContainer}>
            {isEditing ? (
                <div style={{width: '100%'}}>
                     <label htmlFor="profile-picture-upload" style={styles.profilePictureEditContainer}>
                        <img src={profilePicture} alt={name} style={{...styles.avatar, width: '120px', height: '120px'}} />
                        <div style={styles.profilePictureEditOverlay}>
                            <span>✏️ Change</span>
                        </div>
                    </label>
                    <input id="profile-picture-upload" type="file" accept="image/*" style={{display: 'none'}} onChange={handlePictureChange} />
                    
                    <h2 style={{...styles.title, marginTop: '1rem'}}>{currentUser.name}</h2>
                    <p style={{...styles.profileInfo, marginTop: '-1rem', marginBottom: '1.5rem'}}>{currentUser.email}</p>

                    <div style={{width: '100%', textAlign: 'right'}}>
                        <hr style={styles.hr} />
                        <h3 style={{...styles.title, textAlign: 'right', fontSize: '1.2rem'}}>Your Details</h3>
                        <label>Address</label>
                        <input type="text" placeholder="Enter your full address for accurate location" value={address} onChange={e => setAddress(e.target.value)} />
                        
                        <hr style={styles.hr} />
                        <h3 style={{...styles.title, textAlign: 'right', fontSize: '1.2rem'}}>Change Password</h3>
                         <label>Current Password</label>
                        <input type="password" placeholder="Enter current password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} />
                        
                        <label>New Password</label>
                        <input type="password" placeholder="Enter new password" value={newPassword} onChange={e => setNewPassword(e.target.value)} />

                        <label>Confirm New Password</label>
                        <input type="password" placeholder="Confirm new password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />

                        {error && <p style={styles.error}>{error}</p>}
                        <div style={styles.cardActions}>
                            <button className="btn-primary" onClick={handleSave} disabled={isLoading}>
                                {isLoading ? 'Verifying Address...' : 'Save Changes'}
                            </button>
                            <button className="btn-secondary" onClick={handleCancel} disabled={isLoading}>Cancel</button>
                        </div>
                    </div>
                </div>
            ) : (
                <>
                    <img src={currentUser.profilePicture} alt={currentUser.name} style={{...styles.avatar, width: '120px', height: '120px'}} />
                    <h2 style={styles.title}>{currentUser.name}</h2>
                    <p style={styles.profileInfo}>{currentUser.email}</p>
                    <p style={styles.profileInfo}>{currentUser.address}</p>
                    <button className="btn-secondary" onClick={() => setIsEditing(true)} style={{marginTop: '1rem'}}>Edit Profile</button>
                </>
            )}
            
            <hr style={styles.hr} />
            <h3 style={styles.title}>My Posts</h3>
            {posts.length > 0 ? posts.map(post => (
                <PostCard key={post.id} post={post} author={currentUser} currentUser={currentUser} openModal={openModal} addComment={addComment} userMap={userMap} users={users} />
            )) : <p style={styles.emptyState}>You haven't made any posts yet.</p>}
        </div>
    );
};


const FeedbackForm = ({ closeModal }) => {
    const [feedback, setFeedback] = useState('');
    const handleSubmit = (e) => {
        e.preventDefault();
        alert("Thank you for your feedback!");
        closeModal();
    };
    return (
        <form onSubmit={handleSubmit}>
            <h2 style={styles.title}>Provide Feedback</h2>
            <p>We'd love to hear your thoughts, suggestions, or bug reports!</p>
            <textarea
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder="Your feedback here..."
                style={{...styles.input, height: '120px', resize: 'vertical'}}
                required
            ></textarea>
            <button type="submit" className="btn-primary" style={{width: '100%'}}>Submit Feedback</button>
        </form>
    );
};

const CommunityGuidelines = () => (
    <div>
        <h2 style={styles.title}>Community Guidelines</h2>
        <ul style={{ paddingRight: '20px', paddingLeft: 0 }}>
            <li><strong>Be Respectful:</strong> Treat your neighbors with kindness and respect.</li>
            <li><strong>Be a Good Neighbor:</strong> Help out when you can and be reliable.</li>
            <li><strong>Keep it Local:</strong> This platform is for your immediate community.</li>
            <li><strong>No Commercial Activity:</strong> Do not use شارعنا for commercial purposes.</li>
            <li><strong>Stay Safe:</strong> Use caution when meeting neighbors. Meet in public places if possible.</li>
        </ul>
    </div>
);

const DeleteConfirmation = ({ postData, closeModal, deletePost }) => {
    const handleDelete = () => {
        deletePost(postData.postId);
        closeModal();
    };

    return (
        <div>
            <h2 style={styles.title}>Confirm Deletion</h2>
            <p style={{textAlign: 'center', marginBottom: '1.5rem'}}>
                Are you sure you want to delete the post titled "<strong>{postData.postTitle}</strong>"? This action cannot be undone.
            </p>
            <div style={{ ...styles.cardActions, justifyContent: 'center' }}>
                <button className="btn-primary" style={{backgroundColor: 'red'}} onClick={handleDelete}>Confirm Delete</button>
                <button className="btn-secondary" onClick={closeModal}>Cancel</button>
            </div>
        </div>
    );
};

const ChatListView = ({ chats, posts, currentUser, openModal }) => {
    const postMap = useMemo(() => posts.reduce((acc, post) => {
        acc[post.id] = post;
        return acc;
    }, {}), [posts]);

    const sortedChats = [...chats].sort((a, b) => {
        const lastMsgA = a.messages[a.messages.length - 1];
        const lastMsgB = b.messages[b.messages.length - 1];
        if (!lastMsgA) return 1;
        if (!lastMsgB) return -1;
        return lastMsgB.timestamp - lastMsgA.timestamp;
    });

    return (
        <div>
            <h2 style={{ ...styles.title, textAlign: 'right', marginBottom: '1.5rem' }}>Your Chats</h2>
            {sortedChats.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {sortedChats.map(chat => {
                        const post = postMap[chat.postId];
                        if (!post) return null;
                        const lastMessage = chat.messages[chat.messages.length - 1];
                        return (
                            <div key={chat.postId} style={styles.chatListItem} onClick={() => openModal('chat', { post })}>
                                <h3 style={{...styles.postTitle, fontSize: '1.1rem', marginBottom: '0.25rem' }}>{post.title}</h3>
                                {lastMessage ? (
                                    <p style={styles.chatListSnippet}>
                                        <strong style={{fontWeight: 500}}>{lastMessage.authorName === currentUser.name ? 'You' : lastMessage.authorName}: </strong>
                                        {lastMessage.text}
                                    </p>
                                ) : (
                                    <p style={styles.chatListSnippet}>No messages yet. Start the conversation!</p>
                                )}
                            </div>
                        );
                    })}
                </div>
            ) : (
                <p style={styles.emptyState}>You have not joined any chats yet. Find a post and join the chat!</p>
            )}
        </div>
    );
};

const ChatView = ({ post, chat, currentUser, userMap, addMessageToChat }) => {
    const [newMessage, setNewMessage] = useState('');
    const messagesEndRef = React.useRef(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [chat.messages]);
    
    const handleSubmit = (e) => {
        e.preventDefault();
        if (!newMessage.trim()) return;
        const message = {
            id: Date.now(),
            authorName: currentUser.name,
            text: newMessage,
            timestamp: Date.now(),
        };
        addMessageToChat(post.id, message);
        setNewMessage('');
    };

    return (
        <div style={styles.chatContainer}>
            <h3 style={styles.chatHeader}>{post.title}</h3>
            <div style={styles.chatMessagesContainer}>
                {(!chat.messages || chat.messages.length === 0) && (
                    <p style={styles.emptyStateSmall}>Be the first to send a message!</p>
                )}
                {chat.messages && chat.messages.map(msg => {
                    const author = userMap[msg.authorName];
                    const isCurrentUser = msg.authorName === currentUser.name;
                    return (
                        <div key={msg.id} style={{ ...styles.messageBubbleContainer, justifyContent: isCurrentUser ? 'flex-end' : 'flex-start' }}>
                            {!isCurrentUser && <img src={author?.profilePicture} style={styles.chatAvatar} alt={author?.name} />}
                            <div style={{ ...styles.messageBubble, ...(isCurrentUser ? styles.messageBubbleCurrentUser : styles.messageBubbleOtherUser) }}>
                                {!isCurrentUser && <p style={{...styles.authorName, fontSize: '0.9rem', marginBottom: '0.2rem' }}>{author?.name}</p>}
                                <p style={{ margin: 0, wordBreak: 'break-word' }}>{msg.text}</p>
                            </div>
                        </div>
                    );
                })}
                <div ref={messagesEndRef} />
            </div>
            <form onSubmit={handleSubmit} style={styles.chatInputForm}>
                <input
                    type="text"
                    style={styles.chatInput}
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    placeholder="Type a message..."
                    autoFocus
                />
                <button type="submit" className="btn-primary" style={{ borderRadius: '8px 0 0 8px' }}>Send</button>
            </form>
        </div>
    );
};


const FloatingActionButton = ({ onClick, icon }) => (
    <button onClick={onClick} style={styles.fab}>
        {icon}
    </button>
);

const FeedbackButton = ({ onClick }) => (
    <button onClick={onClick} style={styles.feedbackButton}>
        Feedback
    </button>
);

// FIX: Type the styles object with React.CSSProperties to fix all style-related type errors.
const styles: { [key: string]: React.CSSProperties } = {
    appContainer: { maxWidth: '800px', margin: '0 auto', padding: '1rem', position: 'relative' },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem 0', borderBottom: '1px solid var(--border-color)', marginBottom: '1.5rem' },
    logo: { fontSize: '1.5rem', fontWeight: 700, color: 'var(--primary-color)', cursor: 'pointer', fontFamily: "'Tajawal', 'Inter', sans-serif" },
    nav: { display: 'flex', gap: '0.5rem', alignItems: 'center' },
    navButton: { background: 'none', border: 'none', fontSize: '1rem', color: 'var(--text-secondary-color)', cursor: 'pointer', padding: '0.5rem', position: 'relative' },
    authContainer: { background: 'var(--card-background)', padding: '2rem', borderRadius: '12px', boxShadow: 'var(--shadow)', maxWidth: '400px', margin: '4rem auto' },
    title: { textAlign: 'center', marginBottom: '1.5rem', color: 'var(--text-color)' },
    authSwitch: { textAlign: 'center', marginTop: '1rem', color: 'var(--text-secondary-color)' },
    link: { color: 'var(--primary-color)', cursor: 'pointer', textDecoration: 'underline' },
    error: { color: 'red', textAlign: 'center', marginBottom: '1rem' },
    checkboxContainer: { display: 'flex', alignItems: 'center', marginBottom: '1rem', gap: '0.5rem' },
    controlsContainer: { display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' },
    filterContainer: { display: 'flex', gap: '0.5rem' },
    filterButton: { flex: 1, background: 'var(--secondary-color)', border: '1px solid var(--border-color)', color: 'var(--text-secondary-color)' },
    filterButtonActive: { flex: 1, background: 'var(--primary-color)', border: '1px solid var(--primary-color)', color: '#fff' },
    card: { background: 'var(--card-background)', padding: '1.5rem', borderRadius: '12px', boxShadow: 'var(--shadow)', marginBottom: '1.5rem' },
    cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' },
    authorInfo: { display: 'flex', alignItems: 'center', gap: '0.75rem' },
    avatar: { width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover' },
    authorName: { fontWeight: 600 },
    postDate: { fontSize: '0.85rem', color: 'var(--text-secondary-color)' },
    postTitle: { fontSize: '1.25rem', fontWeight: 600, marginBottom: '0.5rem' },
    postDescription: { marginBottom: '1rem', color: 'var(--text-secondary-color)', wordBreak: 'break-word' },
    tag: { padding: '0.25rem 0.75rem', borderRadius: '16px', fontSize: '0.8rem', fontWeight: 500, color: '#fff' },
    cardActions: { display: 'flex', gap: '0.5rem', marginTop: '1rem', justifyContent: 'flex-end' },
    emptyState: { textAlign: 'center', color: 'var(--text-secondary-color)', padding: '2rem' },
    fab: { position: 'fixed', bottom: '2rem', left: '2rem', width: '60px', height: '60px', borderRadius: '50%', background: 'var(--primary-color)', color: '#fff', border: 'none', fontSize: '2rem', boxShadow: 'var(--shadow)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 },
    feedbackButton: { position: 'fixed', bottom: '2rem', right: '2rem', background: 'var(--secondary-color)', color: 'var(--primary-color)', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow)', zIndex: 1000 },
    modalOverlay: { position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000 },
    modalContent: { background: 'var(--card-background)', padding: '0', borderRadius: '12px', width: '90%', maxWidth: '500px', position: 'relative', maxHeight: '90vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' },
    closeButton: { position: 'absolute', top: '1rem', left: '1rem', background: 'none', border: 'none', fontSize: '1.5rem', color: 'var(--text-secondary-color)', cursor: 'pointer', zIndex: 10 },
    input: { width: '100%', padding: '12px', marginBottom: '1rem', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '1rem', backgroundColor: 'var(--secondary-color)' },
    profileContainer: { textAlign: 'center', background: 'var(--card-background)', padding: '2rem', borderRadius: '12px', boxShadow: 'var(--shadow)' },
    profileInfo: { color: 'var(--text-secondary-color)', marginBottom: '0.25rem' },
    hr: { border: 'none', borderTop: '1px solid var(--border-color)', margin: '1.5rem 0' },
    mapContainer: { position: 'relative', width: '100%', height: '500px', backgroundColor: '#e5e5ea', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)' },
    mapDot: { position: 'absolute', width: '12px', height: '12px', borderRadius: '50%', transform: 'translate(-50%, -50%)', border: '2px solid white', boxShadow: '0 2px 4px rgba(0,0,0,0.2)', cursor: 'pointer' },
    mapCard: {
        position: 'absolute',
        transform: 'translate(-50%, calc(-100% - 10px))',
        background: 'var(--card-background)',
        padding: '1rem',
        borderRadius: '8px',
        boxShadow: 'var(--shadow)',
        width: '200px',
        textAlign: 'left',
        zIndex: 2,
    },
    mapCardTitle: {
        fontSize: '1rem',
        fontWeight: 600,
        marginBottom: '0.25rem',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    mapCardAuthor: {
        fontSize: '0.85rem',
        color: 'var(--text-secondary-color)',
        marginBottom: '0.75rem',
    },
    mapCardButton: {
        width: '100%',
        padding: '0.5rem',
        fontSize: '0.9rem',
    },
    profilePictureEditContainer: { position: 'relative', cursor: 'pointer', width: '120px', height: '120px', margin: '0 auto', borderRadius: '50%' },
    profilePictureEditOverlay: {
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: 'rgba(0,0,0,0.6)',
        color: 'white',
        textAlign: 'center',
        padding: '0.5rem 0',
        fontSize: '0.9rem',
        borderBottomLeftRadius: '60px',
        borderBottomRightRadius: '60px',
    },
    postImage: {
        width: 'calc(100% + 3rem)',
        marginLeft: '-1.5rem',
        marginRight: '-1.5rem',
        marginTop: '-1.5rem',
        maxHeight: '400px',
        objectFit: 'cover',
        borderTopLeftRadius: '12px',
        borderTopRightRadius: '12px',
        marginBottom: '1rem',
    },
    imagePreview: {
        width: '100%',
        maxHeight: '200px',
        objectFit: 'contain',
        borderRadius: '8px',
        marginBottom: '1rem',
        border: '1px solid var(--border-color)'
    },
    commentSection: {
        marginTop: '1rem',
        borderTop: '1px solid var(--border-color)',
        paddingTop: '1rem',
    },
    commentsToggle: {
        background: 'none',
        border: 'none',
        color: 'var(--primary-color)',
        cursor: 'pointer',
        padding: '0',
        fontSize: '0.9rem',
        fontWeight: 600,
    },
    commentList: {
        marginTop: '1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
    },
    comment: {
        display: 'flex',
        gap: '0.75rem',
        alignItems: 'flex-start',
    },
    commentAvatar: {
        width: '32px',
        height: '32px',
        borderRadius: '50%',
        objectFit: 'cover',
        marginTop: '4px',
    },
    commentInputContainer: {
        display: 'flex',
        marginTop: '1rem',
    },
    commentInput: {
        flex: 1,
        marginBottom: 0,
        borderLeft: 'none',
        borderRadius: '0 8px 8px 0',
    },
    emptyStateSmall: {
        textAlign: 'center',
        color: 'var(--text-secondary-color)',
        padding: '1rem 0',
        fontSize: '0.9rem',
    },
    suggestionsContainer: {
        position: 'absolute',
        background: 'var(--card-background)',
        border: '1px solid var(--border-color)',
        borderRadius: '8px',
        boxShadow: 'var(--shadow)',
        maxHeight: '150px',
        overflowY: 'auto',
        zIndex: 100,
        width: '100%',
        bottom: '100%',
    },
    suggestionItem: {
        padding: '0.5rem 1rem',
        cursor: 'pointer',
    },
    notificationBadge: {
        position: 'absolute',
        top: '0px',
        left: '0px',
        right: 'auto',
        background: 'red',
        color: 'white',
        borderRadius: '50%',
        width: '18px',
        height: '18px',
        fontSize: '12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 'bold',
    },
    notificationsDropdown: {
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 'auto',
        background: 'var(--card-background)',
        borderRadius: '8px',
        boxShadow: 'var(--shadow)',
        width: '300px',
        maxHeight: '400px',
        overflowY: 'auto',
        zIndex: 1100,
        border: '1px solid var(--border-color)',
    },
    notificationItem: {
        padding: '1rem',
        borderBottom: '1px solid var(--border-color)',
        fontSize: '0.9rem'
    },
    postMenuButton: {
        background: 'none',
        border: 'none',
        fontSize: '1.5rem',
        lineHeight: 1,
        color: 'var(--text-secondary-color)',
        cursor: 'pointer',
        padding: '0.25rem',
    },
    postMenuDropdown: {
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 'auto',
        background: 'var(--card-background)',
        borderRadius: '8px',
        boxShadow: 'var(--shadow)',
        width: '150px',
        zIndex: 10,
        border: '1px solid var(--border-color)',
        overflow: 'hidden',
    },
    postMenuItem: {
        display: 'block',
        width: '100%',
        padding: '0.75rem 1rem',
        background: 'none',
        border: 'none',
        textAlign: 'right',
        fontSize: '0.9rem',
    },
    chatListItem: {
        background: 'var(--card-background)',
        padding: '1.5rem',
        borderRadius: '12px',
        boxShadow: 'var(--shadow)',
        cursor: 'pointer'
    },
    chatListSnippet: {
        color: 'var(--text-secondary-color)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
    },
    chatContainer: {
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width: '100%',
    },
    chatHeader: {
        padding: '1rem 2rem',
        borderBottom: '1px solid var(--border-color)',
        textAlign: 'center',
        flexShrink: 0
    },
    chatMessagesContainer: {
        flex: 1,
        padding: '1rem',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
    },
    messageBubbleContainer: {
        display: 'flex',
        gap: '0.5rem',
        alignItems: 'flex-end',
    },
    messageBubble: {
        padding: '0.75rem 1rem',
        borderRadius: '18px',
        maxWidth: '75%',
    },
    messageBubbleCurrentUser: {
        backgroundColor: 'var(--primary-color)',
        color: 'white',
        borderRadius: '18px 18px 4px 18px',
    },
    messageBubbleOtherUser: {
        backgroundColor: 'var(--secondary-color)',
        color: 'var(--text-color)',
        borderRadius: '18px 18px 18px 4px',
    },
    chatAvatar: {
        width: '32px',
        height: '32px',
        borderRadius: '50%',
        objectFit: 'cover',
    },
    chatInputForm: {
        display: 'flex',
        padding: '1rem',
        borderTop: '1px solid var(--border-color)',
        flexShrink: 0
    },
    chatInput: {
        flex: 1,
        marginBottom: 0,
        borderRight: 'none',
        borderRadius: '0 8px 8px 0',
    }
};

const root = createRoot(document.getElementById('root'));
root.render(<App />);
