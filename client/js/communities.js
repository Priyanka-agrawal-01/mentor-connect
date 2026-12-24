
document.addEventListener('DOMContentLoaded', function() {
    
    initializeCommunities();

    
    const mobileMenuButton = document.getElementById('mobile-menu-button');
    const mobileMenu = document.getElementById('mobile-menu');
    
    if (mobileMenuButton && mobileMenu) {
        mobileMenuButton.addEventListener('click', () => {
            mobileMenu.classList.toggle('hidden');
        });
    }

    
    const communityTabs = document.querySelectorAll('.community-tab');
    
    if (communityTabs.length > 0) {
        communityTabs.forEach(tab => {
            tab.addEventListener('click', (e) => {
                e.preventDefault();
                
                
                communityTabs.forEach(t => {
                    t.classList.remove('active', 'text-leaf-900', 'border-leaf-900');
                    t.classList.add('border-transparent', 'text-leaf-600', 'hover:text-leaf-900');
                });
                
                
                e.currentTarget.classList.add('active', 'text-leaf-900', 'border-leaf-900');
                e.currentTarget.classList.remove('border-transparent', 'text-leaf-600', 'hover:text-leaf-900');
                
                
                const type = e.currentTarget.getAttribute('data-type');
                filterCommunitiesByType(type);
            });
        });
    }

    
    const communitySearch = document.getElementById('community-search');
    
    if (communitySearch) {
        communitySearch.addEventListener('input', (e) => {
            const searchTerm = e.target.value.toLowerCase();
            filterCommunitiesBySearch(searchTerm);
        });
    }

    
    const loadMoreBtn = document.getElementById('load-more-communities');
    
    if (loadMoreBtn) {
        loadMoreBtn.addEventListener('click', () => {
            loadMoreCommunities();
        });
    }
    
    
    const updatePreferencesBtn = document.getElementById('update-preferences-btn');
    if (updatePreferencesBtn) {
        updatePreferencesBtn.addEventListener('click', () => {
            updateUserPreferences();
        });
    }
    
    
    const findCommunitiesBtn = document.getElementById('find-communities-btn');
    if (findCommunitiesBtn) {
        findCommunitiesBtn.addEventListener('click', () => {
            findRecommendedCommunities();
        });
    }
});


let allCommunities = [];
let userCommunities = [];
let currentPage = 1;
let selectedType = 'all';
let lastSearchTerm = '';
let displayedCommunities = 6; 


const mockCommunities = [
    {
        id: 'cs-2024',
        name: 'CSE Batch 2024',
        type: 'batch',
        category: '2024',
        branch: 'computer-science',
        description: 'A community for Computer Science Engineering students from the batch of 2024.',
        memberCount: 156,
        isPublic: true,
        createdAt: '2023-06-15',
        color: 'indigo',
        isMember: true
    },
    {
        id: 'ai-ml',
        name: 'AI & ML Enthusiasts',
        type: 'interest',
        category: 'artificial-intelligence',
        description: 'For students interested in Artificial Intelligence and Machine Learning.',
        memberCount: 234,
        isPublic: true,
        createdAt: '2023-01-10',
        color: 'green',
        isMember: true
    },
    {
        id: 'web-dev',
        name: 'Web Development',
        type: 'interest',
        category: 'web-development',
        description: 'Connect with fellow web developers and share knowledge about the latest technologies.',
        memberCount: 189,
        isPublic: true,
        createdAt: '2023-02-22',
        color: 'yellow',
        isMember: true
    },
    {
        id: 'ece-2023',
        name: 'ECE Batch 2023',
        type: 'batch',
        category: '2023',
        branch: 'electronics',
        description: 'A community for Electronics and Communication Engineering students from the batch of 2023.',
        memberCount: 112,
        isPublic: true,
        createdAt: '2022-12-05',
        color: 'blue',
        isMember: false
    },
    {
        id: 'mech-community',
        name: 'Mechanical Engineering Hub',
        type: 'branch',
        category: 'mechanical',
        description: 'A dedicated space for mechanical engineering students to connect and collaborate.',
        memberCount: 97,
        isPublic: true,
        createdAt: '2023-03-14',
        color: 'red',
        isMember: false
    },
    {
        id: 'data-science',
        name: 'Data Science Network',
        type: 'interest',
        category: 'data-science',
        description: 'A group for data science enthusiasts to discuss projects, techniques, and opportunities.',
        memberCount: 178,
        isPublic: true,
        createdAt: '2023-04-03',
        color: 'purple',
        isMember: false
    },
    {
        id: 'it-2022',
        name: 'IT Batch 2022',
        type: 'batch',
        category: '2022',
        branch: 'information-technology',
        description: 'For IT students from the batch of 2022 to stay connected and share experiences.',
        memberCount: 143,
        isPublic: true,
        createdAt: '2022-08-22',
        color: 'blue',
        isMember: false
    },
    {
        id: 'civil-eng',
        name: 'Civil Engineering Community',
        type: 'branch',
        category: 'civil',
        description: 'Connect with fellow civil engineering students and professionals.',
        memberCount: 84,
        isPublic: true,
        createdAt: '2023-02-18',
        color: 'gray',
        isMember: false
    },
    {
        id: 'mobile-dev',
        name: 'Mobile App Developers',
        type: 'interest',
        category: 'mobile-development',
        description: 'A community for Android, iOS, and cross-platform mobile app developers.',
        memberCount: 156,
        isPublic: true,
        createdAt: '2023-05-12',
        color: 'blue',
        isMember: false
    },
    {
        id: 'cloud-computing',
        name: 'Cloud Computing Group',
        type: 'interest',
        category: 'cloud-computing',
        description: 'Discuss cloud platforms, services, and best practices with fellow enthusiasts.',
        memberCount: 112,
        isPublic: true,
        createdAt: '2023-03-27',
        color: 'teal',
        isMember: false
    },
    {
        id: 'cs-2023',
        name: 'CSE Batch 2023',
        type: 'batch',
        category: '2023',
        branch: 'computer-science',
        description: 'A community for Computer Science Engineering students from the batch of 2023.',
        memberCount: 168,
        isPublic: true,
        createdAt: '2022-07-08',
        color: 'indigo',
        isMember: false
    },
    {
        id: 'ece-community',
        name: 'Electronics Engineers',
        type: 'branch',
        category: 'electronics',
        description: 'Share knowledge and collaborate on electronics and communication engineering projects.',
        memberCount: 132,
        isPublic: true,
        createdAt: '2023-01-30',
        color: 'yellow',
        isMember: false
    }
];


function initializeCommunities() {
    
    allCommunities = mockCommunities;
    userCommunities = mockCommunities.filter(community => community.isMember);
    
    
    renderCommunities(allCommunities.slice(0, displayedCommunities));
    renderUserCommunities(userCommunities);
}


function renderCommunities(communities) {
    const communitiesGrid = document.getElementById('communities-grid');
    
    if (!communitiesGrid) return;
    
    
    communitiesGrid.innerHTML = '';
    
    if (communities.length === 0) {
        communitiesGrid.innerHTML = `
            <div class="col-span-full text-center py-8">
                <p class="text-leaf-600">No communities found matching your criteria.</p>
            </div>
        `;
        return;
    }
    
    communities.forEach(community => {
        const communityCard = document.createElement('div');
        communityCard.className = 'bg-white rounded-2xl overflow-hidden flex flex-col cursor-pointer';
        communityCard.setAttribute('data-community-id', community.id);
        communityCard.setAttribute('data-community-type', community.type);
        
        const typeLabel = community.type.charAt(0).toUpperCase() + community.type.slice(1);
        
        communityCard.innerHTML = `
            <div class="batch-tile px-5 pt-4 pb-5" data-type="${community.type}">
                <p class="text-sm font-medium">${typeLabel}</p>
                <h3 class="font-display font-semibold text-2xl leading-tight mt-1">${community.name}</h3>
            </div>
            <div class="p-5 flex flex-col flex-1">
                <p class="text-leaf-600 mb-4">${community.description.substring(0, 80)}${community.description.length > 80 ? '...' : ''}</p>
                <div class="flex flex-wrap gap-y-1 items-center text-sm text-leaf-600 mb-5">
                    <span class="flex items-center mr-4">
                        <i class="fas fa-users mr-1"></i> ${community.memberCount} members
                    </span>
                    <span class="flex items-center">
                        <i class="fas fa-calendar-alt mr-1"></i> ${formatDate(community.createdAt)}
                    </span>
                </div>
                <div class="flex flex-wrap gap-2 mt-auto">
                    <a href="community-detail.html?id=${community.id}" class="border border-leaf-900 text-leaf-900 hover:bg-leaf-50 font-medium px-4 py-2 rounded-full">View Details</a>
                    <button class="join-community-btn font-medium px-4 py-2 rounded-full ${community.isMember ? 'bg-leaf-100 text-leaf-600' : 'bg-leaf-900 text-white hover:bg-leaf-800'}" 
                        data-community-id="${community.id}" ${community.isMember ? 'disabled' : ''}>
                        ${community.isMember ? 'Joined' : 'Join'}
                    </button>
                </div>
            </div>
        `;
        
        communitiesGrid.appendChild(communityCard);
    });
    
    
    const joinButtons = document.querySelectorAll('.join-community-btn');
    joinButtons.forEach(button => {
        if (!button.disabled) {
            button.addEventListener('click', (e) => {
                e.stopPropagation();
                const communityId = button.getAttribute('data-community-id');
                joinCommunity(communityId, button);
            });
        }
    });
    
    
    const communityCards = document.querySelectorAll('#communities-grid > div');
    communityCards.forEach(card => {
        card.addEventListener('click', () => {
            const communityId = card.getAttribute('data-community-id');
            window.location.href = `community-detail.html?id=${communityId}`;
        });
    });
}


function renderUserCommunities(communities) {
    const userCommunitiesList = document.getElementById('my-communities-list');
    
    if (!userCommunitiesList) return;
    
    
    userCommunitiesList.innerHTML = '';
    
    if (communities.length === 0) {
        userCommunitiesList.innerHTML = `
            <li class="text-leaf-600 text-sm py-2">
                You are not a member of any communities yet.
            </li>
        `;
        return;
    }
    
    communities.forEach(community => {
        const communityItem = document.createElement('li');
        communityItem.className = 'flex items-center py-2 hover:bg-leaf-50 rounded-xl px-2';
        communityItem.innerHTML = `
            <span class="batch-tile w-4 h-4 rounded mr-3 flex-shrink-0" data-type="${community.type}"></span>
            <a href="community-detail.html?id=${community.id}" class="text-leaf-900 hover:underline">${community.name}</a>
        `;
        
        userCommunitiesList.appendChild(communityItem);
    });
}


function filterCommunitiesByType(type) {
    selectedType = type;
    let filteredCommunities = [...allCommunities];
    
    if (type !== 'all') {
        filteredCommunities = allCommunities.filter(community => community.type === type);
    }
    
    
    if (lastSearchTerm) {
        filteredCommunities = filterBySearch(filteredCommunities, lastSearchTerm);
    }
    
    
    currentPage = 1;
    renderCommunities(filteredCommunities.slice(0, displayedCommunities));
}


function filterCommunitiesBySearch(searchTerm) {
    lastSearchTerm = searchTerm;
    let filteredCommunities = [...allCommunities];
    
    
    if (selectedType !== 'all') {
        filteredCommunities = filteredCommunities.filter(community => community.type === selectedType);
    }
    
    
    if (searchTerm) {
        filteredCommunities = filterBySearch(filteredCommunities, searchTerm);
    }
    
    
    currentPage = 1;
    renderCommunities(filteredCommunities.slice(0, displayedCommunities));
}


function filterBySearch(communities, searchTerm) {
    return communities.filter(community => {
        return (
            community.name.toLowerCase().includes(searchTerm) ||
            community.description.toLowerCase().includes(searchTerm) ||
            community.category.toLowerCase().includes(searchTerm)
        );
    });
}


function updateUserPreferences() {
    const branchSelect = document.getElementById('user-branch');
    const batchSelect = document.getElementById('user-batch');
    const interestCheckboxes = document.querySelectorAll('input[type="checkbox"][id^="interest-"]');
    
    let interests = [];
    interestCheckboxes.forEach(checkbox => {
        if (checkbox.checked) {
            interests.push(checkbox.value);
        }
    });
    
    
    
    showToast('Your preferences have been updated!');
    
    
    findRecommendedCommunities();
}


function findRecommendedCommunities() {
    const branchSelect = document.getElementById('user-branch');
    const batchSelect = document.getElementById('user-batch');
    const interestCheckboxes = document.querySelectorAll('input[type="checkbox"][id^="interest-"]:checked');
    
    const branch = branchSelect ? branchSelect.value : '';
    const batch = batchSelect ? batchSelect.value : '';
    const interests = Array.from(interestCheckboxes).map(cb => cb.value);
    
    
    let recommendedCommunities = allCommunities.filter(community => {
        if (community.type === 'branch' && community.category === branch) {
            return true;
        }
        if (community.type === 'batch' && community.category === batch) {
            return true;
        }
        if (community.type === 'interest' && interests.includes(community.category)) {
            return true;
        }
        return false;
    });
    
    
    if (recommendedCommunities.length === 0) {
        showToast('No exact matches found. Showing all communities.', 'info');
        recommendedCommunities = allCommunities;
    } else {
        showToast(`Found ${recommendedCommunities.length} communities that match your interests!`, 'success');
    }
    
    
    selectedType = 'all';
    lastSearchTerm = '';
    currentPage = 1;
    
    
    const allTab = document.querySelector('.community-tab[data-type="all"]');
    if (allTab) {
        const communityTabs = document.querySelectorAll('.community-tab');
        communityTabs.forEach(t => {
            t.classList.remove('active', 'text-leaf-900', 'border-leaf-900');
            t.classList.add('border-transparent', 'text-leaf-600', 'hover:text-leaf-900');
        });
        allTab.classList.add('active', 'text-leaf-900', 'border-leaf-900');
        allTab.classList.remove('border-transparent', 'text-leaf-600', 'hover:text-leaf-900');
    }
    
    
    renderCommunities(recommendedCommunities.slice(0, displayedCommunities));
}


function joinCommunity(communityId, buttonElement) {
    
    const communityIndex = allCommunities.findIndex(c => c.id === communityId);
    
    if (communityIndex === -1) return;
    
    
    allCommunities[communityIndex].isMember = true;
    
    
    buttonElement.textContent = 'Joined';
    buttonElement.classList.remove('bg-leaf-900', 'text-white', 'hover:bg-leaf-800');
    buttonElement.classList.add('bg-leaf-100', 'text-leaf-600');
    buttonElement.disabled = true;
    
    
    userCommunities.push(allCommunities[communityIndex]);
    
    
    renderUserCommunities(userCommunities);
    
    
    showToast(`You have joined ${allCommunities[communityIndex].name}!`);
}


function loadMoreCommunities() {
    currentPage++;
    
    let filteredCommunities = [...allCommunities];
    
    
    if (selectedType !== 'all') {
        filteredCommunities = filteredCommunities.filter(community => community.type === selectedType);
    }
    
    
    if (lastSearchTerm) {
        filteredCommunities = filterBySearch(filteredCommunities, lastSearchTerm);
    }
    
    const start = (currentPage - 1) * displayedCommunities;
    const end = currentPage * displayedCommunities;
    
    
    if (end >= filteredCommunities.length) {
        document.getElementById('load-more-communities').classList.add('hidden');
    }
    
    renderCommunities(filteredCommunities.slice(start, end));
}


function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}


function showToast(message, type = 'success') {
    const toast = document.createElement('div');
    toast.className = `fixed bottom-4 right-4 px-5 py-3 rounded-2xl shadow-lg transition-all transform translate-y-0 opacity-100 z-50 ${
        type === 'error' ? 'bg-red-600' : 'bg-leaf-800'
    } text-white`;
    
    toast.innerHTML = `
        <div class="flex items-center">
            <i class="fas ${
                type === 'success' ? 'fa-check-circle' : 
                type === 'error' ? 'fa-exclamation-circle' : 
                type === 'info' ? 'fa-info-circle' : 'fa-check-circle'
            } mr-2"></i>
            <span>${message}</span>
        </div>
    `;
    
    document.body.appendChild(toast);
    
    
    setTimeout(() => {
        toast.classList.add('translate-y-0', 'opacity-100');
        toast.classList.remove('translate-y-full', 'opacity-0');
    }, 10);
    
    
    setTimeout(() => {
        toast.classList.add('translate-y-full', 'opacity-0');
        toast.classList.remove('translate-y-0', 'opacity-100');
        
        
        setTimeout(() => {
            document.body.removeChild(toast);
        }, 300);
    }, 3000);
}
